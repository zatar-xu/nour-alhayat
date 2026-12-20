/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

import {
  AppRegistry,
  Image,
  Platform,
  type EmitterSubscription,
} from 'react-native';

import { TrackPlayer, emitter } from './trackPlayerModule';
import {
  type PlayerConfig,
  type RemoteControlConfig,
  type BrowseCategory,
  type BrowseItem,
  type BrowseTreeInfo,
  type MediaItem,
  type MediaUrl,
  type Progress,
  type RepeatMode,
  type PreloadOptions,
  DEFAULT_PLAYER_CONFIG,
  DEFAULT_ANDROID_PLAYER_CONFIG,
  DEFAULT_CACHE_CONFIG,
} from './interfaces';
import {
  Event,
  type PlayerEventListener,
  type BackgroundEvent,
  type BrowseRefreshRequestedEvent,
} from './events';
import { type PlaybackState } from './events';
import { headlessDataToBackgroundEvent } from './backgroundEvents';
import { dispatchRemoteCommand, REMOTE_COMMAND_EVENT } from './remoteHandlers';

export { registerRemoteHandlers } from './remoteHandlers';

let isPlayerSetup = false;
let hasWarnedIosBackgroundHandler = false;
let hasWarnedWebBackgroundHandler = false;

// Matches RFC 3986 URI schemes (e.g. `http:`, `file:`, `asset:`,
// `content:`, `ipod-library:`, `data:`).
const HAS_URI_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/**
 * Normalizes a single URL string into one of:
 *  - `http(s)://...` — remote stream
 *  - `file://...` — local file (absolute path; bare paths get the scheme prepended)
 *  - `asset://<name>` — platform-managed asset (iOS bundle resource, Android raw/drawable)
 *  - any other scheme is passed through verbatim (e.g. `content://`, `data:`, `ipod-library://`)
 *
 * Native code only ever sees these canonical forms.
 */
function normalizeUrlString(raw: string): string {
  if (raw.length === 0) return raw;
  if (HAS_URI_SCHEME.test(raw)) return raw;
  if (raw.startsWith('/')) return `file://${raw}`;
  return `asset://${raw}`;
}

/**
 * Resolves a `require()`'d asset to a canonical URL string.
 * In dev this is usually `http://localhost:8081/...`; in release builds it
 * may be a bare path (iOS) or a bare asset name (Android), which we route
 * through `normalizeUrlString`.
 */
function resolveAssetNumber(asset: number): string {
  const resolved = Image.resolveAssetSource(asset);
  if (resolved?.uri == null) {
    throw new Error(
      `@nour/rntp-player: Image.resolveAssetSource(${asset}) returned no URI. ` +
        `Make sure the asset is bundled (e.g. add the extension to metro's assetExts).`
    );
  }
  return normalizeUrlString(resolved.uri);
}

function resolveUrl(
  url: MediaUrl
): string | { uri: string; headers?: Record<string, string> } {
  if (typeof url === 'number') return resolveAssetNumber(url);
  if (typeof url === 'string') return normalizeUrlString(url);

  // Object form: `{ uri, headers?, bundle? }`. `uri` may itself be a
  // `require()` number; resolve it to a string first.
  const innerString =
    typeof url.uri === 'number' ? resolveAssetNumber(url.uri) : url.uri;
  // iOS-style bundle prefix: `{ uri: 'foo.mp3', bundle: 'Sounds' }` →
  // `asset://Sounds.bundle/foo.mp3`. Only meaningful for bare names; ignored
  // when `uri` already has a scheme.
  const prefixed =
    url.bundle &&
    !HAS_URI_SCHEME.test(innerString) &&
    !innerString.startsWith('/')
      ? `${url.bundle}.bundle/${innerString}`
      : innerString;
  const normalized = normalizeUrlString(prefixed);
  return url.headers
    ? { uri: normalized, headers: url.headers }
    : { uri: normalized };
}

function resolveMediaItem(item: MediaItem): MediaItem {
  return {
    ...item,
    url: resolveUrl(item.url),
    ...(item.artworkUrl != null
      ? { artworkUrl: resolveUrl(item.artworkUrl) }
      : {}),
  };
}

// ─── Background Events ──────────────────────────────

export type BackgroundEventHandler = (event: BackgroundEvent) => Promise<void>;

const ANDROID_BACKGROUND_TASK = 'TrackPlayerServiceBridge';
let backgroundHandlerFactory: (() => BackgroundEventHandler) | null = null;
const listenerRegistry = new Map<string, Set<(payload: unknown) => unknown>>();
let pendingBrowseRefresh: BrowseRefreshRequestedEvent | null = null;
let warnedUnobservedBrowseRefresh = false;

async function dispatchListeners(
  event: string,
  payload: unknown
): Promise<void> {
  const listeners = Array.from(listenerRegistry.get(event) ?? []);
  if (event === Event.BrowseRefreshRequested) {
    pendingBrowseRefresh = listeners.length
      ? null
      : (payload as BrowseRefreshRequestedEvent);
    if (
      !listeners.length &&
      Platform.OS === 'android' &&
      __DEV__ &&
      !warnedUnobservedBrowseRefresh
    ) {
      warnedUnobservedBrowseRefresh = true;
      console.warn(
        '@nour/rntp-player: Event.BrowseRefreshRequested arrived before any listener was registered; register it synchronously inside registerPlaybackSession so it runs inside the headless task'
      );
    }
  }
  const results = listeners.map((listener) => {
    try {
      return listener(payload);
    } catch (error) {
      return Promise.reject(error);
    }
  });
  for (const result of await Promise.allSettled(results)) {
    if (result.status === 'rejected') console.error(result.reason);
  }
}

if (Platform.OS === 'ios') {
  emitter.addListener(Event.BrowseRefreshRequested, (payload: unknown) => {
    if (listenerRegistry.get(Event.BrowseRefreshRequested)?.size) {
      pendingBrowseRefresh = null;
    } else {
      dispatchListeners(Event.BrowseRefreshRequested, payload);
    }
  });
}

if (Platform.OS === 'android') {
  AppRegistry.registerHeadlessTask(ANDROID_BACKGROUND_TASK, () => {
    return async (data: {
      event: string;
      payload?: Record<string, unknown>;
      rntpTaskToken?: string;
    }) => {
      try {
        if (data.event === REMOTE_COMMAND_EVENT) {
          await dispatchRemoteCommand(
            data.payload as Parameters<typeof dispatchRemoteCommand>[0]
          );
          return;
        }
        if (
          data.event !== Event.BrowseRefreshRequested &&
          backgroundHandlerFactory
        ) {
          const handler = backgroundHandlerFactory();
          await handler(headlessDataToBackgroundEvent(data));
          return;
        }

        await dispatchListeners(data.event, data.payload ?? {});
      } finally {
        if (data.rntpTaskToken) {
          if (__DEV__) {
            console.log(
              `[RNTP-HEADLESS] completion token=${data.rntpTaskToken}`
            );
          }
          TrackPlayer.completeHeadlessTask(data.rntpTaskToken);
        }
      }
    };
  });
} else {
  emitter.addListener(REMOTE_COMMAND_EVENT, (payload: unknown) =>
    dispatchRemoteCommand(
      payload as Parameters<typeof dispatchRemoteCommand>[0]
    )
  );
}

// ─── Setup ───────────────────────────────────────────

/**
 * Merges user config with defaults. TS is the source of truth; native receives a full config.
 */
function normalizePlayerConfig(options: PlayerConfig) {
  const android = options.android
    ? {
        ...DEFAULT_ANDROID_PLAYER_CONFIG,
        ...options.android,
        autoStartJs:
          options.android.autoStartJs ??
          DEFAULT_ANDROID_PLAYER_CONFIG.autoStartJs ??
          false,
      }
    : DEFAULT_ANDROID_PLAYER_CONFIG;
  const cache = options.cache
    ? { ...DEFAULT_CACHE_CONFIG, ...options.cache }
    : undefined;
  return {
    ...DEFAULT_PLAYER_CONFIG,
    ...options,
    contentType: options.contentType ?? DEFAULT_PLAYER_CONFIG.contentType,
    handleAudioBecomingNoisy:
      options.handleAudioBecomingNoisy ??
      DEFAULT_PLAYER_CONFIG.handleAudioBecomingNoisy,
    autoUpdateMetadataFromStream:
      options.autoUpdateMetadataFromStream ??
      DEFAULT_PLAYER_CONFIG.autoUpdateMetadataFromStream,
    audioMixing: options.audioMixing ?? DEFAULT_PLAYER_CONFIG.audioMixing,
    liveResumeBehavior:
      options.liveResumeBehavior ?? DEFAULT_PLAYER_CONFIG.liveResumeBehavior,
    ...(cache ? { cache } : {}),
    ...(options.progressSync ? { progressSync: options.progressSync } : {}),
    android,
  };
}

/**
 * Initializes the native player and applies initial options.
 * Must be called once before using any other API.
 * Defaults are defined in TS; native receives a full config.
 *
 * @remarks
 * - **Android**: Call it from registerPlaybackSession when remote handlers or background
 *   and car starts matter; handlers only take over after setup in the same runtime.
 * - **Android**: capabilities and skip intervals keep the values from the last
 *   {@link setCommands} call across app launches and headless starts. Setup resets
 *   handling to `'native'` and clears per-command handling so transport works without
 *   JS listeners. Until the first `setCommands`, capabilities are PlayPause only
 *   and skip intervals are 15 seconds.
 * - **Android**: controller startup is asynchronous. Commands issued during startup
 *   are buffered in order without an operation limit. A 10-second deadline covers
 *   connection and configuration acknowledgement; draining buffered work has no
 *   deadline. A connection or configuration failure discards pending work, releases
 *   the connection, and emits {@link Event.PlaybackError} with code
 *   `'controller-connection-failed'`. Call `destroy()` then `setupPlayer()` to recover.
 * - **Android**: playback and queue getters return defaults until startup finishes.
 *   Do not gate startup writes on these reads: an empty `getQueue()` during startup
 *   does not mean the service has no queue. For example, playback started by Android
 *   Auto may already be active. Issue intended startup writes without conditional
 *   startup reads, and use playback events to observe subsequent state changes.
 * - **Android**: after startup, synchronous JS getters wait for earlier calls on the
 *   native module queue before reading the controller on main. Player mutations such
 *   as `clear(); add(item); getQueue()` are visible in that read. Service operations
 *   awaiting media resolution or a custom-command barrier can still be pending.
 *   Native callers already on main read immediately to avoid blocking that queue.
 * - **Android**: `destroy()` discards buffered work while connecting. After startup
 *   it runs after pending commands, so `pause(); clear(); destroy()` delivers the
 *   clear before release.
 * - **iOS with CarPlay**: Start the React Native host without a window in
 *   `application(_:didFinishLaunchingWithOptions:)` using
 *   `factory.rootViewFactory.initializeReactHost(withLaunchOptions:devMenuConfiguration:)`;
 *   attach the phone window with `startReactNative` in the scene delegate.
 * - Later calls in the same JS runtime are ignored (with a development warning)
 */
export function setupPlayer(options: PlayerConfig = {}): void {
  if (isPlayerSetup) {
    if (__DEV__) {
      console.warn('setupPlayer() already called; ignoring.');
    }
    return;
  }

  TrackPlayer.setupPlayer(normalizePlayerConfig(options));
  isPlayerSetup = true;
}

/**
 * Registers the app's playback session logic: a function that runs immediately at
 * registration and is the process-scoped home for playback-critical code. Call once from
 * `index.js`, before `AppRegistry.registerComponent`. Listeners registered inside it live
 * as long as the JS runtime — they survive UI unmounts (app swiped away while music
 * continues), unlike listeners registered in components.
 *
 * @remarks
 * - Events reach listeners registered here in the foreground and in the background. On Android, background delivery arrives through the library's built-in forwarding; on iOS, ordinary emitter delivery continues during audio background playback.
 * - If the app also registers {@link registerBackgroundEventHandler}, other background events go exclusively to that handler. {@link Event.BrowseRefreshRequested} always reaches session listeners on Android.
 * - On Android, async listeners registered inside the session are awaited during background delivery with a guaranteed execution window.
 * - Apps typically call this once from `index.js`, but multiple calls are allowed and each invokes its session function.
 *
 * @since 5.9.2
 */
export function registerPlaybackSession(
  session: () => void | Promise<void>
): void {
  const result = session();
  if (result) {
    result.catch((error) => console.error(error));
  }
}

/**
 * Android only. Headless JS handler while the app UI is backgrounded. Normalizes Headless
 * payloads to {@link BackgroundEvent} before invoking the handler.
 *
 * @remarks
 * - Use {@link registerPlaybackSession} instead; session listeners returning a promise get the same guaranteed background execution window. This handler is kept for backwards compatibility.
 * - iOS: no-op — use {@link addEventListener} (including audio background with UIBackgroundModes `audio`).
 * - Register from `index.js` before `AppRegistry.registerComponent`. Handler receives {@link BackgroundEvent}; keep work under ~5s.
 * - When no handler is registered, background events are delivered to {@link addEventListener} listeners instead.
 * - {@link Event.BrowseRefreshRequested} always goes to session listeners, even when this handler is registered.
 * - UI foreground on Android: events are delivered to {@link addEventListener}.
 * - Only receives remote events when {@link setCommands} uses `handling: 'js'` or `'hybrid'` for that command; default `native` performs actions without invoking this handler.
 * - Android remote commands do not start a cold JS runtime. A JS-authority command falls back to native behavior when no usable runtime exists, and its remote event is not replayed later.
 */
export function registerBackgroundEventHandler(
  factory: () => BackgroundEventHandler
): void {
  if (Platform.OS === 'android') {
    backgroundHandlerFactory = factory;
    return;
  }
  if (Platform.OS === 'web') {
    if (__DEV__ && !hasWarnedWebBackgroundHandler) {
      hasWarnedWebBackgroundHandler = true;
      console.warn(
        '@nour/rntp-player: registerBackgroundEventHandler is Android-only. On web use addEventListener.'
      );
    }
    return;
  }
  if (__DEV__ && !hasWarnedIosBackgroundHandler) {
    hasWarnedIosBackgroundHandler = true;
    console.warn(
      '@nour/rntp-player: registerBackgroundEventHandler is Android-only. On iOS use addEventListener (works in background with UIBackgroundModes audio).'
    );
  }
}

// ─── Events ──────────────────────────────────────────

/**
 * Subscribe to player events (payload only; the event name is the first argument).
 *
 * @remarks
 * - iOS: foreground and audio background (UIBackgroundModes `audio`).
 * - Web: `destroy()` no longer removes listeners. Call the subscription's `remove()` before registering it again after setup.
 * - Android: events go to {@link registerBackgroundEventHandler} when the app is not foregrounded; if no background handler is registered, they arrive here instead. {@link Event.BrowseRefreshRequested} always arrives here.
 * - On Android, while the app is backgrounded, a listener that returns a promise is awaited: the library holds a wakelock until it settles, for up to five seconds (30 for BrowseRefreshRequested). Return the promise instead of discarding it with `void`, or the work can be frozen until the app is next opened. See {@link PlayerEventListener}.
 * - Listeners registered inside components are removed when the UI unmounts (for example, when the app is swiped away while music continues); {@link registerPlaybackSession} is the recommended place for playback-critical listeners.
 * - Remote control events are emitted only when {@link setCommands} uses `handling: 'js'` or `'hybrid'` for that command.
 * - Android remote commands do not start a cold JS runtime. Without a usable runtime, JS-authority commands fall back to native behavior and emit no stale event later.
 */
export function addEventListener<T extends Event>(
  event: T,
  listener: PlayerEventListener<T>
): EmitterSubscription {
  const registryListener = (payload: unknown) =>
    (listener as (payload: unknown) => unknown)(payload);
  const emitterSubscription = emitter.addListener(event, registryListener);
  let listeners = listenerRegistry.get(event);
  if (!listeners) {
    listeners = new Set();
    listenerRegistry.set(event, listeners);
  }
  listeners.add(registryListener);

  if (
    event === Event.BrowseRefreshRequested &&
    listeners.size === 1 &&
    pendingBrowseRefresh !== null
  ) {
    Promise.resolve().then(() => {
      if (pendingBrowseRefresh !== null && listenerRegistry.get(event)?.size) {
        dispatchListeners(event, pendingBrowseRefresh);
      }
    });
  }

  return {
    remove() {
      emitterSubscription.remove();
      const registeredListeners = listenerRegistry.get(event);
      registeredListeners?.delete(registryListener);
      if (registeredListeners?.size === 0) {
        listenerRegistry.delete(event);
      }
    },
  } as EmitterSubscription;
}

// ─── Playback ────────────────────────────────────────

/** Start playback. */
export function play(): void {
  TrackPlayer.play();
}

/** Pause playback. */
export function pause(): void {
  TrackPlayer.pause();
}

/** Stop playback and reset position. Queue is preserved. */
export function stop(): void {
  TrackPlayer.stop();
}

/** Seek to a position in seconds. */
export function seekTo(position: number): void {
  TrackPlayer.seekTo(position);
}

/**
 * Move the current isLive item to now without changing play/pause intention.
 * @since 5.7.0
 */
export function seekToLiveEdge(): void {
  TrackPlayer.seekToLiveEdge();
}

/** Seek by a relative offset in seconds (negative = rewind). */
export function seekBy(offset: number): void {
  TrackPlayer.seekBy(offset);
}

/** Skip to the next item in the queue. */
export function skipToNext(): void {
  TrackPlayer.skipToNext();
}

/**
 * Skip to the previous item in the queue.
 * On iOS and web, restarts the current item instead when playback is more than 3 seconds in.
 * On Android, always moves to the previous item, or does nothing if none exists.
 */
export function skipToPrevious(): void {
  TrackPlayer.skipToPrevious();
}

/** Skip to a specific index in the queue. */
export function skipToIndex(index: number): void {
  TrackPlayer.skipToIndex(index);
}

/**
 * Re-prepares the current media item after a playback error.
 * No-op if the player is not in an error state.
 * Does not auto-play — call {@link play} after if needed.
 */
export function retry(): void {
  TrackPlayer.retry();
}

/** Set the playback speed (1.0 = normal). */
export function setPlaybackSpeed(speed: number): void {
  TrackPlayer.setPlaybackSpeed(speed);
}

export function setPlaybackPitch(pitch: number): void {
  TrackPlayer.setPlaybackPitch(pitch);
}

/** Set the player volume (0.0 to 1.0). */
export function setVolume(volume: number): void {
  TrackPlayer.setVolume(volume);
}

// ─── Queue ───────────────────────────────────────────

/**
 * Clears the queue, adds the media item, and resets position.
 * To begin playback, call {@link play} after this.
 */
export function setMediaItem(mediaItem: MediaItem): void {
  TrackPlayer.setMediaItem(resolveMediaItem(mediaItem));
}

/**
 * Clears the queue, adds the media items, and resets position.
 * @param startIndex The index of the item to start from (default: 0).
 */
export function setMediaItems(mediaItems: MediaItem[], startIndex = 0): void {
  TrackPlayer.setMediaItems(mediaItems.map(resolveMediaItem), startIndex);
}

/** Append a media item to the end of the queue. */
export function addMediaItem(mediaItem: MediaItem): void {
  TrackPlayer.addMediaItem(resolveMediaItem(mediaItem));
}

/** Append media items to the end of the queue. */
export function addMediaItems(mediaItems: MediaItem[]): void {
  TrackPlayer.addMediaItems(mediaItems.map(resolveMediaItem));
}

/** Insert a media item at the given index. */
export function insertMediaItem(index: number, mediaItem: MediaItem): void {
  TrackPlayer.insertMediaItem(index, resolveMediaItem(mediaItem));
}

/** Insert media items starting at the given index. */
export function insertMediaItems(index: number, mediaItems: MediaItem[]): void {
  TrackPlayer.insertMediaItems(index, mediaItems.map(resolveMediaItem));
}

/** Remove the media item at the given index. */
export function removeMediaItem(index: number): void {
  TrackPlayer.removeMediaItem(index);
}

/**
 * Remove media items in the range [fromIndex, toIndex).
 * @param fromIndex Start of range (inclusive)
 * @param toIndex End of range (exclusive)
 */
export function removeMediaItems(fromIndex: number, toIndex: number): void {
  TrackPlayer.removeMediaItems(fromIndex, toIndex);
}

/** Clear all media items from the queue. */
export function clear(): void {
  TrackPlayer.clear();
}

/** Clears the on-disk audio cache. For debugging; next playback will re-download. */
export function clearCache(): void {
  TrackPlayer.clearCache();
}

/**
 * Preload a media item into the cache for instant playback later.
 * Works independently of the queue — any future play of the same URL
 * will be a cache hit.
 */
export function preload(item: MediaItem, options?: PreloadOptions): void {
  TrackPlayer.preload(resolveMediaItem(item), options?.duration ?? -1);
}

/**
 * Cancel an in-progress preload for the given media item.
 * Completed data may remain cached.
 */
export function cancelPreload(item: MediaItem): void {
  TrackPlayer.cancelPreload(resolveMediaItem(item));
}

/**
 * Replace the media item at the given index.
 * May continue playback seamlessly if the URL hasn't changed.
 */
export function replaceMediaItem(index: number, mediaItem: MediaItem): void {
  TrackPlayer.replaceMediaItem(index, resolveMediaItem(mediaItem));
}

/** Move a media item from one position to another. */
export function moveMediaItem(fromIndex: number, toIndex: number): void {
  TrackPlayer.moveMediaItem(fromIndex, toIndex);
}

/**
 * Update display metadata for a media item without interrupting playback.
 * Only provided fields are updated; omitted fields keep their current values.
 * Useful for livestreams/radio where metadata changes while the stream URL stays the same.
 */
export function updateMetadata(
  index: number,
  metadata: {
    title?: string;
    artist?: string;
    albumTitle?: string;
    artworkUrl?: MediaUrl;
  }
): void {
  const resolved =
    metadata.artworkUrl != null
      ? { ...metadata, artworkUrl: resolveUrl(metadata.artworkUrl) }
      : metadata;
  TrackPlayer.updateMetadata(index, resolved);
}

// ─── State Getters (sync) ────────────────────────────

/**
 * Gets the current playback state.
 * @remarks Android returns `'idle'` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
export function getPlaybackState(): PlaybackState {
  return TrackPlayer.getPlaybackState() as PlaybackState;
}

/**
 * Whether the player is currently producing audio output.
 * @remarks Android returns `false` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
export function isPlaying(): boolean {
  return TrackPlayer.isPlaying();
}

/**
 * Gets position, duration, buffered position, and cached position in seconds.
 * @remarks Android returns zeros until startup finishes. Do not gate startup
 * writes on these values; see {@link setupPlayer}.
 */
export function getProgress(): Progress {
  // `getProgress()` is typed `UnsafeObject`; cast once to its real shape.
  // `cached` is optional (web engines omit it).
  const result = TrackPlayer.getProgress() as {
    position: number;
    duration: number;
    buffered: number;
    cached?: number;
  };
  return {
    position: result.position,
    duration: result.duration,
    buffered: result.buffered,
    cached: result.cached ?? 0,
  };
}

/**
 * Gets the current playback speed.
 * @remarks Android returns `1` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
export function getPlaybackSpeed(): number {
  return TrackPlayer.getPlaybackSpeed();
}

/**
 * Gets the current player volume (0.0 to 1.0).
 * @remarks Android returns `1` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
export function getVolume(): number {
  return TrackPlayer.getVolume();
}

/**
 * Gets the currently active media item, or null if none.
 * @remarks Android returns `null` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
export function getActiveMediaItem(): MediaItem | null {
  return TrackPlayer.getActiveMediaItem() as MediaItem | null;
}

/**
 * Gets the index of the currently active media item, or null if none.
 * @remarks Android returns `null` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
export function getActiveMediaItemIndex(): number | null {
  return TrackPlayer.getActiveMediaItemIndex();
}

/**
 * Gets all media items in the queue.
 * @remarks Android returns `[]` until startup finishes, even if the service is
 * already playing. Do not gate startup writes on this value; see {@link setupPlayer}.
 */
export function getQueue(): MediaItem[] {
  return TrackPlayer.getQueue() as MediaItem[];
}

/**
 * Gets the current repeat mode.
 * @remarks Android returns `'off'` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
export function getRepeatMode(): RepeatMode {
  return TrackPlayer.getRepeatMode() as RepeatMode;
}

/**
 * Whether shuffle is enabled.
 * @remarks Android returns `false` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
export function isShuffleEnabled(): boolean {
  return TrackPlayer.isShuffleEnabled();
}

// ─── Player Options ──────────────────────────────────

/**
 * Update remote control configuration at runtime.
 * Use this to change which commands appear in the notification/lock screen
 * (e.g., disable skip buttons on a single-item queue).
 *
 * @remarks
 * Configures the **native** media session (lock screen, notification, Android Auto).
 * With `handling: 'native'` (default), actions run without JavaScript.
 * `handling: 'js'` / `'hybrid'` emit remote events when a usable runtime exists. A remote command never starts a cold
 * Android runtime; JS-authority commands fall back to native behavior in that case
 * and are not replayed later.
 *
 * Android persists capabilities and skip intervals for cold playback-service starts.
 * Handling and per-command handling stay in memory and apply only while the owning
 * RNTP controller is connected. System Previous/Next, including notification overflow
 * buttons and media keys, run natively under legacy handling.
 * On Android, `setupPlayer` preserves capabilities and skip intervals, but resets
 * handling to `'native'` and clears `perCommandHandling`. iOS and web retain both
 * legacy handling settings across setup. On Android and iOS, optional fields omitted
 * from a `setCommands` call keep their previous value; on web, each call replaces the
 * whole configuration. To reset them, pass them explicitly,
 * e.g. `setCommands({ capabilities: [PlayerCommand.PlayPause], handling: 'native',
 * forwardInterval: 15, backwardInterval: 15 })`. When switching to `'hybrid'`, pass
 * `perCommandHandling`; otherwise any map retained since the last setup applies.
 */
export function setCommands(commands: RemoteControlConfig): void {
  TrackPlayer.setCommands(commands);
}

/** Set the repeat mode. */
export function setRepeatMode(mode: RepeatMode): void {
  TrackPlayer.setRepeatMode(mode);
}

/** Enable or disable shuffle. */
export function setShuffleEnabled(enabled: boolean): void {
  TrackPlayer.setShuffleEnabled(enabled);
}

// ─── Progress Sync ───────────────────────────────────

/** Update the HTTP headers used for progress sync POST requests. */
export function updateProgressSyncHeaders(
  headers: Record<string, string>
): void {
  TrackPlayer.updateProgressSyncHeaders(headers);
}

// ─── Browse Tree ─────────────────────────────────────

function resolveBrowseItem(item: BrowseItem): BrowseItem {
  return {
    ...item,
    ...(item.url != null ? { url: resolveUrl(item.url) } : {}),
    ...(item.artworkUrl != null
      ? { artworkUrl: resolveUrl(item.artworkUrl) }
      : {}),
    ...(item.children != null
      ? { children: item.children.map(resolveBrowseItem) }
      : {}),
  };
}

/**
 * Set the media browse tree for Android Auto and CarPlay.
 * Each category becomes a top-level browsable folder (Android Auto) or tab (CarPlay);
 * its items can be playable tracks or browsable containers with children.
 *
 * When a user selects a playable item, the native player loads its siblings
 * as the queue and starts playback without JS intervention.
 *
 * @remarks
 * - On CarPlay, a maximum of 4 tabs are shown. If more than 4 categories are provided,
 *   the first 3 become tabs and the rest are grouped under a "More" tab.
 * - A cold CarPlay connection immediately shows the last published browse tree,
 *   then refreshes when JavaScript publishes another tree.
 * - Maximum nesting depth: 4 levels (matching CarPlay's navigation stack limit).
 * - Call again to update the tree (e.g. after loading new content)
 * - Listen for {@link Event.BrowseRefreshRequested} to refresh when a car starts browsing.
 */
export function setBrowseTree(categories: BrowseCategory[]): void {
  const resolved = categories.map((cat) => ({
    ...cat,
    items: cat.items.map(resolveBrowseItem),
  }));
  TrackPlayer.setBrowseTree(resolved);
}

/**
 * Reports whether native holds a persisted browse tree, and its revision, which
 * increments on every accepted {@link setBrowseTree} call.
 *
 * Use this in {@link registerPlaybackSession} to avoid replacing a non-empty
 * native snapshot with a bundled baseline. Web returns
 * `{ isEmpty: true, revision: 0 }`.
 *
 * @since 5.10.0
 */
export function getBrowseTreeInfo(): BrowseTreeInfo {
  return TrackPlayer.getBrowseTreeInfo();
}

// ─── Sleep Timer ─────────────────────────────────────

/**
 * Sets a countdown sleep timer. Playback pauses after `seconds` of wall clock time.
 * The timer keeps counting even if playback is paused.
 *
 * @param seconds Duration in seconds before playback pauses.
 * @param options.fadeOutSeconds Gradually reduce volume over the last N seconds.
 *   Clamped to `seconds` if it exceeds it. Defaults to 0 (no fade).
 *
 * @remarks Cancels any existing sleep timer (last one wins).
 */
export function sleepAfterTime(
  seconds: number,
  options?: { fadeOutSeconds?: number }
): void {
  TrackPlayer.sleepAfterTime(seconds, options?.fadeOutSeconds ?? 0);
}

/**
 * Pauses playback after the media item at `index` finishes playing.
 *
 * @param index Queue index of the target media item. Defaults to the active item.
 *
 * @remarks
 * - Cancels any existing sleep timer (last one wins).
 * - Index is absolute — queue mutations after setting may shift which item it points to.
 * - No fade-out support (no known time horizon).
 */
export function sleepAfterMediaItemAtIndex(index?: number): void {
  const resolvedIndex = index ?? getActiveMediaItemIndex() ?? 0;
  TrackPlayer.sleepAfterMediaItemAtIndex(resolvedIndex);
}

export type SleepTimerState =
  | {
      type: 'time';
      remainingSeconds: number;
      fadeOutSeconds: number;
    }
  | {
      type: 'mediaItem';
      index: number;
    }
  | null;

/**
 * Returns the current sleep timer state, or `null` if none is active.
 */
export function getSleepTimer(): SleepTimerState {
  const result = TrackPlayer.getSleepTimer();
  if (result == null) return null;
  // TurboModule codegen exposes native object returns as an untyped UnsafeObject.
  return result as SleepTimerState;
}

/**
 * Cancels the active sleep timer. If a volume fade is in progress,
 * restores the original volume immediately.
 */
export function cancelSleepTimer(): void {
  TrackPlayer.cancelSleepTimer();
}

// ─── Destroy ─────────────────────────────────────────

/**
 * Tears down the player and releases all resources.
 * After calling this, you must call `setupPlayer()` again to use the player.
 *
 * @remarks
 * Runtime event subscriptions and remote-handler registrations survive destroy.
 * On web, `destroy()` no longer removes listeners; call each subscription's
 * `remove()` before registering it again after setup.
 * Remote handlers resume after setup with the retained capabilities and skip
 * intervals. Android setup resets legacy command handling to native; iOS and web
 * preserve handling and per-command handling.
 * Android discards buffered commands while connecting. After startup, commands
 * issued before `destroy()` finish before the controller connection is released.
 */
export function destroy(): void {
  TrackPlayer.destroy();
  isPlayerSetup = false;
}
