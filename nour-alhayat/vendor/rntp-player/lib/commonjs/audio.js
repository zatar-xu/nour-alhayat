"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.addEventListener = addEventListener;
exports.addMediaItem = addMediaItem;
exports.addMediaItems = addMediaItems;
exports.cancelPreload = cancelPreload;
exports.cancelSleepTimer = cancelSleepTimer;
exports.clear = clear;
exports.clearCache = clearCache;
exports.destroy = destroy;
exports.getActiveMediaItem = getActiveMediaItem;
exports.getActiveMediaItemIndex = getActiveMediaItemIndex;
exports.getBrowseTreeInfo = getBrowseTreeInfo;
exports.getPlaybackSpeed = getPlaybackSpeed;
exports.getPlaybackState = getPlaybackState;
exports.getProgress = getProgress;
exports.getQueue = getQueue;
exports.getRepeatMode = getRepeatMode;
exports.getSleepTimer = getSleepTimer;
exports.getVolume = getVolume;
exports.insertMediaItem = insertMediaItem;
exports.insertMediaItems = insertMediaItems;
exports.isPlaying = isPlaying;
exports.isShuffleEnabled = isShuffleEnabled;
exports.moveMediaItem = moveMediaItem;
exports.pause = pause;
exports.play = play;
exports.preload = preload;
exports.registerBackgroundEventHandler = registerBackgroundEventHandler;
exports.registerPlaybackSession = registerPlaybackSession;
Object.defineProperty(exports, "registerRemoteHandlers", {
  enumerable: true,
  get: function () {
    return _remoteHandlers.registerRemoteHandlers;
  }
});
exports.removeMediaItem = removeMediaItem;
exports.removeMediaItems = removeMediaItems;
exports.replaceMediaItem = replaceMediaItem;
exports.retry = retry;
exports.seekBy = seekBy;
exports.seekTo = seekTo;
exports.seekToLiveEdge = seekToLiveEdge;
exports.setBrowseTree = setBrowseTree;
exports.setCommands = setCommands;
exports.setMediaItem = setMediaItem;
exports.setMediaItems = setMediaItems;
exports.setPlaybackPitch = setPlaybackPitch;
exports.setPlaybackSpeed = setPlaybackSpeed;
exports.setRepeatMode = setRepeatMode;
exports.setShuffleEnabled = setShuffleEnabled;
exports.setVolume = setVolume;
exports.setupPlayer = setupPlayer;
exports.skipToIndex = skipToIndex;
exports.skipToNext = skipToNext;
exports.skipToPrevious = skipToPrevious;
exports.sleepAfterMediaItemAtIndex = sleepAfterMediaItemAtIndex;
exports.sleepAfterTime = sleepAfterTime;
exports.stop = stop;
exports.updateMetadata = updateMetadata;
exports.updateProgressSyncHeaders = updateProgressSyncHeaders;
var _reactNative = require("react-native");
var _trackPlayerModule = require("./trackPlayerModule");
var _index = require("./interfaces/index.js");
var _index2 = require("./events/index.js");
var _backgroundEvents = require("./backgroundEvents.js");
var _remoteHandlers = require("./remoteHandlers.js");
/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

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
function normalizeUrlString(raw) {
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
function resolveAssetNumber(asset) {
  const resolved = _reactNative.Image.resolveAssetSource(asset);
  if (resolved?.uri == null) {
    throw new Error(`@nour/rntp-player: Image.resolveAssetSource(${asset}) returned no URI. ` + `Make sure the asset is bundled (e.g. add the extension to metro's assetExts).`);
  }
  return normalizeUrlString(resolved.uri);
}
function resolveUrl(url) {
  if (typeof url === 'number') return resolveAssetNumber(url);
  if (typeof url === 'string') return normalizeUrlString(url);

  // Object form: `{ uri, headers?, bundle? }`. `uri` may itself be a
  // `require()` number; resolve it to a string first.
  const innerString = typeof url.uri === 'number' ? resolveAssetNumber(url.uri) : url.uri;
  // iOS-style bundle prefix: `{ uri: 'foo.mp3', bundle: 'Sounds' }` →
  // `asset://Sounds.bundle/foo.mp3`. Only meaningful for bare names; ignored
  // when `uri` already has a scheme.
  const prefixed = url.bundle && !HAS_URI_SCHEME.test(innerString) && !innerString.startsWith('/') ? `${url.bundle}.bundle/${innerString}` : innerString;
  const normalized = normalizeUrlString(prefixed);
  return url.headers ? {
    uri: normalized,
    headers: url.headers
  } : {
    uri: normalized
  };
}
function resolveMediaItem(item) {
  return {
    ...item,
    url: resolveUrl(item.url),
    ...(item.artworkUrl != null ? {
      artworkUrl: resolveUrl(item.artworkUrl)
    } : {})
  };
}

// ─── Background Events ──────────────────────────────

const ANDROID_BACKGROUND_TASK = 'TrackPlayerServiceBridge';
let backgroundHandlerFactory = null;
const listenerRegistry = new Map();
let pendingBrowseRefresh = null;
let warnedUnobservedBrowseRefresh = false;
async function dispatchListeners(event, payload) {
  const listeners = Array.from(listenerRegistry.get(event) ?? []);
  if (event === _index2.Event.BrowseRefreshRequested) {
    pendingBrowseRefresh = listeners.length ? null : payload;
    if (!listeners.length && _reactNative.Platform.OS === 'android' && __DEV__ && !warnedUnobservedBrowseRefresh) {
      warnedUnobservedBrowseRefresh = true;
      console.warn('@nour/rntp-player: Event.BrowseRefreshRequested arrived before any listener was registered; register it synchronously inside registerPlaybackSession so it runs inside the headless task');
    }
  }
  const results = listeners.map(listener => {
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
if (_reactNative.Platform.OS === 'ios') {
  _trackPlayerModule.emitter.addListener(_index2.Event.BrowseRefreshRequested, payload => {
    if (listenerRegistry.get(_index2.Event.BrowseRefreshRequested)?.size) {
      pendingBrowseRefresh = null;
    } else {
      dispatchListeners(_index2.Event.BrowseRefreshRequested, payload);
    }
  });
}
if (_reactNative.Platform.OS === 'android') {
  _reactNative.AppRegistry.registerHeadlessTask(ANDROID_BACKGROUND_TASK, () => {
    return async data => {
      try {
        if (data.event === _remoteHandlers.REMOTE_COMMAND_EVENT) {
          await (0, _remoteHandlers.dispatchRemoteCommand)(data.payload);
          return;
        }
        if (data.event !== _index2.Event.BrowseRefreshRequested && backgroundHandlerFactory) {
          const handler = backgroundHandlerFactory();
          await handler((0, _backgroundEvents.headlessDataToBackgroundEvent)(data));
          return;
        }
        await dispatchListeners(data.event, data.payload ?? {});
      } finally {
        if (data.rntpTaskToken) {
          if (__DEV__) {
            console.log(`[RNTP-HEADLESS] completion token=${data.rntpTaskToken}`);
          }
          _trackPlayerModule.TrackPlayer.completeHeadlessTask(data.rntpTaskToken);
        }
      }
    };
  });
} else {
  _trackPlayerModule.emitter.addListener(_remoteHandlers.REMOTE_COMMAND_EVENT, payload => (0, _remoteHandlers.dispatchRemoteCommand)(payload));
}

// ─── Setup ───────────────────────────────────────────

/**
 * Merges user config with defaults. TS is the source of truth; native receives a full config.
 */
function normalizePlayerConfig(options) {
  const android = options.android ? {
    ..._index.DEFAULT_ANDROID_PLAYER_CONFIG,
    ...options.android,
    autoStartJs: options.android.autoStartJs ?? _index.DEFAULT_ANDROID_PLAYER_CONFIG.autoStartJs ?? false
  } : _index.DEFAULT_ANDROID_PLAYER_CONFIG;
  const cache = options.cache ? {
    ..._index.DEFAULT_CACHE_CONFIG,
    ...options.cache
  } : undefined;
  return {
    ..._index.DEFAULT_PLAYER_CONFIG,
    ...options,
    contentType: options.contentType ?? _index.DEFAULT_PLAYER_CONFIG.contentType,
    handleAudioBecomingNoisy: options.handleAudioBecomingNoisy ?? _index.DEFAULT_PLAYER_CONFIG.handleAudioBecomingNoisy,
    autoUpdateMetadataFromStream: options.autoUpdateMetadataFromStream ?? _index.DEFAULT_PLAYER_CONFIG.autoUpdateMetadataFromStream,
    audioMixing: options.audioMixing ?? _index.DEFAULT_PLAYER_CONFIG.audioMixing,
    liveResumeBehavior: options.liveResumeBehavior ?? _index.DEFAULT_PLAYER_CONFIG.liveResumeBehavior,
    ...(cache ? {
      cache
    } : {}),
    ...(options.progressSync ? {
      progressSync: options.progressSync
    } : {}),
    android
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
function setupPlayer(options = {}) {
  if (isPlayerSetup) {
    if (__DEV__) {
      console.warn('setupPlayer() already called; ignoring.');
    }
    return;
  }
  _trackPlayerModule.TrackPlayer.setupPlayer(normalizePlayerConfig(options));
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
function registerPlaybackSession(session) {
  const result = session();
  if (result) {
    result.catch(error => console.error(error));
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
function registerBackgroundEventHandler(factory) {
  if (_reactNative.Platform.OS === 'android') {
    backgroundHandlerFactory = factory;
    return;
  }
  if (_reactNative.Platform.OS === 'web') {
    if (__DEV__ && !hasWarnedWebBackgroundHandler) {
      hasWarnedWebBackgroundHandler = true;
      console.warn('@nour/rntp-player: registerBackgroundEventHandler is Android-only. On web use addEventListener.');
    }
    return;
  }
  if (__DEV__ && !hasWarnedIosBackgroundHandler) {
    hasWarnedIosBackgroundHandler = true;
    console.warn('@nour/rntp-player: registerBackgroundEventHandler is Android-only. On iOS use addEventListener (works in background with UIBackgroundModes audio).');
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
function addEventListener(event, listener) {
  const registryListener = payload => listener(payload);
  const emitterSubscription = _trackPlayerModule.emitter.addListener(event, registryListener);
  let listeners = listenerRegistry.get(event);
  if (!listeners) {
    listeners = new Set();
    listenerRegistry.set(event, listeners);
  }
  listeners.add(registryListener);
  if (event === _index2.Event.BrowseRefreshRequested && listeners.size === 1 && pendingBrowseRefresh !== null) {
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
    }
  };
}

// ─── Playback ────────────────────────────────────────

/** Start playback. */
function play() {
  _trackPlayerModule.TrackPlayer.play();
}

/** Pause playback. */
function pause() {
  _trackPlayerModule.TrackPlayer.pause();
}

/** Stop playback and reset position. Queue is preserved. */
function stop() {
  _trackPlayerModule.TrackPlayer.stop();
}

/** Seek to a position in seconds. */
function seekTo(position) {
  _trackPlayerModule.TrackPlayer.seekTo(position);
}

/**
 * Move the current isLive item to now without changing play/pause intention.
 * @since 5.7.0
 */
function seekToLiveEdge() {
  _trackPlayerModule.TrackPlayer.seekToLiveEdge();
}

/** Seek by a relative offset in seconds (negative = rewind). */
function seekBy(offset) {
  _trackPlayerModule.TrackPlayer.seekBy(offset);
}

/** Skip to the next item in the queue. */
function skipToNext() {
  _trackPlayerModule.TrackPlayer.skipToNext();
}

/**
 * Skip to the previous item in the queue.
 * On iOS and web, restarts the current item instead when playback is more than 3 seconds in.
 * On Android, always moves to the previous item, or does nothing if none exists.
 */
function skipToPrevious() {
  _trackPlayerModule.TrackPlayer.skipToPrevious();
}

/** Skip to a specific index in the queue. */
function skipToIndex(index) {
  _trackPlayerModule.TrackPlayer.skipToIndex(index);
}

/**
 * Re-prepares the current media item after a playback error.
 * No-op if the player is not in an error state.
 * Does not auto-play — call {@link play} after if needed.
 */
function retry() {
  _trackPlayerModule.TrackPlayer.retry();
}

/** Set the playback speed (1.0 = normal). */
function setPlaybackSpeed(speed) {
  _trackPlayerModule.TrackPlayer.setPlaybackSpeed(speed);
}
function setPlaybackPitch(pitch) {
  _trackPlayerModule.TrackPlayer.setPlaybackPitch(pitch);
}

/** Set the player volume (0.0 to 1.0). */
function setVolume(volume) {
  _trackPlayerModule.TrackPlayer.setVolume(volume);
}

// ─── Queue ───────────────────────────────────────────

/**
 * Clears the queue, adds the media item, and resets position.
 * To begin playback, call {@link play} after this.
 */
function setMediaItem(mediaItem) {
  _trackPlayerModule.TrackPlayer.setMediaItem(resolveMediaItem(mediaItem));
}

/**
 * Clears the queue, adds the media items, and resets position.
 * @param startIndex The index of the item to start from (default: 0).
 */
function setMediaItems(mediaItems, startIndex = 0) {
  _trackPlayerModule.TrackPlayer.setMediaItems(mediaItems.map(resolveMediaItem), startIndex);
}

/** Append a media item to the end of the queue. */
function addMediaItem(mediaItem) {
  _trackPlayerModule.TrackPlayer.addMediaItem(resolveMediaItem(mediaItem));
}

/** Append media items to the end of the queue. */
function addMediaItems(mediaItems) {
  _trackPlayerModule.TrackPlayer.addMediaItems(mediaItems.map(resolveMediaItem));
}

/** Insert a media item at the given index. */
function insertMediaItem(index, mediaItem) {
  _trackPlayerModule.TrackPlayer.insertMediaItem(index, resolveMediaItem(mediaItem));
}

/** Insert media items starting at the given index. */
function insertMediaItems(index, mediaItems) {
  _trackPlayerModule.TrackPlayer.insertMediaItems(index, mediaItems.map(resolveMediaItem));
}

/** Remove the media item at the given index. */
function removeMediaItem(index) {
  _trackPlayerModule.TrackPlayer.removeMediaItem(index);
}

/**
 * Remove media items in the range [fromIndex, toIndex).
 * @param fromIndex Start of range (inclusive)
 * @param toIndex End of range (exclusive)
 */
function removeMediaItems(fromIndex, toIndex) {
  _trackPlayerModule.TrackPlayer.removeMediaItems(fromIndex, toIndex);
}

/** Clear all media items from the queue. */
function clear() {
  _trackPlayerModule.TrackPlayer.clear();
}

/** Clears the on-disk audio cache. For debugging; next playback will re-download. */
function clearCache() {
  _trackPlayerModule.TrackPlayer.clearCache();
}

/**
 * Preload a media item into the cache for instant playback later.
 * Works independently of the queue — any future play of the same URL
 * will be a cache hit.
 */
function preload(item, options) {
  _trackPlayerModule.TrackPlayer.preload(resolveMediaItem(item), options?.duration ?? -1);
}

/**
 * Cancel an in-progress preload for the given media item.
 * Completed data may remain cached.
 */
function cancelPreload(item) {
  _trackPlayerModule.TrackPlayer.cancelPreload(resolveMediaItem(item));
}

/**
 * Replace the media item at the given index.
 * May continue playback seamlessly if the URL hasn't changed.
 */
function replaceMediaItem(index, mediaItem) {
  _trackPlayerModule.TrackPlayer.replaceMediaItem(index, resolveMediaItem(mediaItem));
}

/** Move a media item from one position to another. */
function moveMediaItem(fromIndex, toIndex) {
  _trackPlayerModule.TrackPlayer.moveMediaItem(fromIndex, toIndex);
}

/**
 * Update display metadata for a media item without interrupting playback.
 * Only provided fields are updated; omitted fields keep their current values.
 * Useful for livestreams/radio where metadata changes while the stream URL stays the same.
 */
function updateMetadata(index, metadata) {
  const resolved = metadata.artworkUrl != null ? {
    ...metadata,
    artworkUrl: resolveUrl(metadata.artworkUrl)
  } : metadata;
  _trackPlayerModule.TrackPlayer.updateMetadata(index, resolved);
}

// ─── State Getters (sync) ────────────────────────────

/**
 * Gets the current playback state.
 * @remarks Android returns `'idle'` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
function getPlaybackState() {
  return _trackPlayerModule.TrackPlayer.getPlaybackState();
}

/**
 * Whether the player is currently producing audio output.
 * @remarks Android returns `false` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
function isPlaying() {
  return _trackPlayerModule.TrackPlayer.isPlaying();
}

/**
 * Gets position, duration, buffered position, and cached position in seconds.
 * @remarks Android returns zeros until startup finishes. Do not gate startup
 * writes on these values; see {@link setupPlayer}.
 */
function getProgress() {
  // `getProgress()` is typed `UnsafeObject`; cast once to its real shape.
  // `cached` is optional (web engines omit it).
  const result = _trackPlayerModule.TrackPlayer.getProgress();
  return {
    position: result.position,
    duration: result.duration,
    buffered: result.buffered,
    cached: result.cached ?? 0
  };
}

/**
 * Gets the current playback speed.
 * @remarks Android returns `1` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
function getPlaybackSpeed() {
  return _trackPlayerModule.TrackPlayer.getPlaybackSpeed();
}

/**
 * Gets the current player volume (0.0 to 1.0).
 * @remarks Android returns `1` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
function getVolume() {
  return _trackPlayerModule.TrackPlayer.getVolume();
}

/**
 * Gets the currently active media item, or null if none.
 * @remarks Android returns `null` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
function getActiveMediaItem() {
  return _trackPlayerModule.TrackPlayer.getActiveMediaItem();
}

/**
 * Gets the index of the currently active media item, or null if none.
 * @remarks Android returns `null` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
function getActiveMediaItemIndex() {
  return _trackPlayerModule.TrackPlayer.getActiveMediaItemIndex();
}

/**
 * Gets all media items in the queue.
 * @remarks Android returns `[]` until startup finishes, even if the service is
 * already playing. Do not gate startup writes on this value; see {@link setupPlayer}.
 */
function getQueue() {
  return _trackPlayerModule.TrackPlayer.getQueue();
}

/**
 * Gets the current repeat mode.
 * @remarks Android returns `'off'` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
function getRepeatMode() {
  return _trackPlayerModule.TrackPlayer.getRepeatMode();
}

/**
 * Whether shuffle is enabled.
 * @remarks Android returns `false` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
function isShuffleEnabled() {
  return _trackPlayerModule.TrackPlayer.isShuffleEnabled();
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
function setCommands(commands) {
  _trackPlayerModule.TrackPlayer.setCommands(commands);
}

/** Set the repeat mode. */
function setRepeatMode(mode) {
  _trackPlayerModule.TrackPlayer.setRepeatMode(mode);
}

/** Enable or disable shuffle. */
function setShuffleEnabled(enabled) {
  _trackPlayerModule.TrackPlayer.setShuffleEnabled(enabled);
}

// ─── Progress Sync ───────────────────────────────────

/** Update the HTTP headers used for progress sync POST requests. */
function updateProgressSyncHeaders(headers) {
  _trackPlayerModule.TrackPlayer.updateProgressSyncHeaders(headers);
}

// ─── Browse Tree ─────────────────────────────────────

function resolveBrowseItem(item) {
  return {
    ...item,
    ...(item.url != null ? {
      url: resolveUrl(item.url)
    } : {}),
    ...(item.artworkUrl != null ? {
      artworkUrl: resolveUrl(item.artworkUrl)
    } : {}),
    ...(item.children != null ? {
      children: item.children.map(resolveBrowseItem)
    } : {})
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
function setBrowseTree(categories) {
  const resolved = categories.map(cat => ({
    ...cat,
    items: cat.items.map(resolveBrowseItem)
  }));
  _trackPlayerModule.TrackPlayer.setBrowseTree(resolved);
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
function getBrowseTreeInfo() {
  return _trackPlayerModule.TrackPlayer.getBrowseTreeInfo();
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
function sleepAfterTime(seconds, options) {
  _trackPlayerModule.TrackPlayer.sleepAfterTime(seconds, options?.fadeOutSeconds ?? 0);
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
function sleepAfterMediaItemAtIndex(index) {
  const resolvedIndex = index ?? getActiveMediaItemIndex() ?? 0;
  _trackPlayerModule.TrackPlayer.sleepAfterMediaItemAtIndex(resolvedIndex);
}
/**
 * Returns the current sleep timer state, or `null` if none is active.
 */
function getSleepTimer() {
  const result = _trackPlayerModule.TrackPlayer.getSleepTimer();
  if (result == null) return null;
  // TurboModule codegen exposes native object returns as an untyped UnsafeObject.
  return result;
}

/**
 * Cancels the active sleep timer. If a volume fade is in progress,
 * restores the original volume immediately.
 */
function cancelSleepTimer() {
  _trackPlayerModule.TrackPlayer.cancelSleepTimer();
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
function destroy() {
  _trackPlayerModule.TrackPlayer.destroy();
  isPlayerSetup = false;
}
//# sourceMappingURL=audio.js.map