/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */
import { type EmitterSubscription } from 'react-native';
import { type PlayerConfig, type RemoteControlConfig, type BrowseCategory, type BrowseTreeInfo, type MediaItem, type MediaUrl, type Progress, type RepeatMode, type PreloadOptions } from './interfaces';
import { Event, type PlayerEventListener, type BackgroundEvent } from './events';
import { type PlaybackState } from './events';
export { registerRemoteHandlers } from './remoteHandlers';
export type BackgroundEventHandler = (event: BackgroundEvent) => Promise<void>;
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
export declare function setupPlayer(options?: PlayerConfig): void;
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
export declare function registerPlaybackSession(session: () => void | Promise<void>): void;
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
export declare function registerBackgroundEventHandler(factory: () => BackgroundEventHandler): void;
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
export declare function addEventListener<T extends Event>(event: T, listener: PlayerEventListener<T>): EmitterSubscription;
/** Start playback. */
export declare function play(): void;
/** Pause playback. */
export declare function pause(): void;
/** Stop playback and reset position. Queue is preserved. */
export declare function stop(): void;
/** Seek to a position in seconds. */
export declare function seekTo(position: number): void;
/**
 * Move the current isLive item to now without changing play/pause intention.
 * @since 5.7.0
 */
export declare function seekToLiveEdge(): void;
/** Seek by a relative offset in seconds (negative = rewind). */
export declare function seekBy(offset: number): void;
/** Skip to the next item in the queue. */
export declare function skipToNext(): void;
/**
 * Skip to the previous item in the queue.
 * On iOS and web, restarts the current item instead when playback is more than 3 seconds in.
 * On Android, always moves to the previous item, or does nothing if none exists.
 */
export declare function skipToPrevious(): void;
/** Skip to a specific index in the queue. */
export declare function skipToIndex(index: number): void;
/**
 * Re-prepares the current media item after a playback error.
 * No-op if the player is not in an error state.
 * Does not auto-play — call {@link play} after if needed.
 */
export declare function retry(): void;
/** Set the playback speed (1.0 = normal). */
export declare function setPlaybackSpeed(speed: number): void;
export declare function setPlaybackPitch(pitch: number): void;
/** Set the player volume (0.0 to 1.0). */
export declare function setVolume(volume: number): void;
/**
 * Clears the queue, adds the media item, and resets position.
 * To begin playback, call {@link play} after this.
 */
export declare function setMediaItem(mediaItem: MediaItem): void;
/**
 * Clears the queue, adds the media items, and resets position.
 * @param startIndex The index of the item to start from (default: 0).
 */
export declare function setMediaItems(mediaItems: MediaItem[], startIndex?: number): void;
/** Append a media item to the end of the queue. */
export declare function addMediaItem(mediaItem: MediaItem): void;
/** Append media items to the end of the queue. */
export declare function addMediaItems(mediaItems: MediaItem[]): void;
/** Insert a media item at the given index. */
export declare function insertMediaItem(index: number, mediaItem: MediaItem): void;
/** Insert media items starting at the given index. */
export declare function insertMediaItems(index: number, mediaItems: MediaItem[]): void;
/** Remove the media item at the given index. */
export declare function removeMediaItem(index: number): void;
/**
 * Remove media items in the range [fromIndex, toIndex).
 * @param fromIndex Start of range (inclusive)
 * @param toIndex End of range (exclusive)
 */
export declare function removeMediaItems(fromIndex: number, toIndex: number): void;
/** Clear all media items from the queue. */
export declare function clear(): void;
/** Clears the on-disk audio cache. For debugging; next playback will re-download. */
export declare function clearCache(): void;
/**
 * Preload a media item into the cache for instant playback later.
 * Works independently of the queue — any future play of the same URL
 * will be a cache hit.
 */
export declare function preload(item: MediaItem, options?: PreloadOptions): void;
/**
 * Cancel an in-progress preload for the given media item.
 * Completed data may remain cached.
 */
export declare function cancelPreload(item: MediaItem): void;
/**
 * Replace the media item at the given index.
 * May continue playback seamlessly if the URL hasn't changed.
 */
export declare function replaceMediaItem(index: number, mediaItem: MediaItem): void;
/** Move a media item from one position to another. */
export declare function moveMediaItem(fromIndex: number, toIndex: number): void;
/**
 * Update display metadata for a media item without interrupting playback.
 * Only provided fields are updated; omitted fields keep their current values.
 * Useful for livestreams/radio where metadata changes while the stream URL stays the same.
 */
export declare function updateMetadata(index: number, metadata: {
    title?: string;
    artist?: string;
    albumTitle?: string;
    artworkUrl?: MediaUrl;
}): void;
/**
 * Gets the current playback state.
 * @remarks Android returns `'idle'` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
export declare function getPlaybackState(): PlaybackState;
/**
 * Whether the player is currently producing audio output.
 * @remarks Android returns `false` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
export declare function isPlaying(): boolean;
/**
 * Gets position, duration, buffered position, and cached position in seconds.
 * @remarks Android returns zeros until startup finishes. Do not gate startup
 * writes on these values; see {@link setupPlayer}.
 */
export declare function getProgress(): Progress;
/**
 * Gets the current playback speed.
 * @remarks Android returns `1` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
export declare function getPlaybackSpeed(): number;
/**
 * Gets the current player volume (0.0 to 1.0).
 * @remarks Android returns `1` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
export declare function getVolume(): number;
/**
 * Gets the currently active media item, or null if none.
 * @remarks Android returns `null` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
export declare function getActiveMediaItem(): MediaItem | null;
/**
 * Gets the index of the currently active media item, or null if none.
 * @remarks Android returns `null` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
export declare function getActiveMediaItemIndex(): number | null;
/**
 * Gets all media items in the queue.
 * @remarks Android returns `[]` until startup finishes, even if the service is
 * already playing. Do not gate startup writes on this value; see {@link setupPlayer}.
 */
export declare function getQueue(): MediaItem[];
/**
 * Gets the current repeat mode.
 * @remarks Android returns `'off'` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
export declare function getRepeatMode(): RepeatMode;
/**
 * Whether shuffle is enabled.
 * @remarks Android returns `false` until startup finishes. Do not gate startup
 * writes on this value; see {@link setupPlayer}.
 */
export declare function isShuffleEnabled(): boolean;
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
export declare function setCommands(commands: RemoteControlConfig): void;
/** Set the repeat mode. */
export declare function setRepeatMode(mode: RepeatMode): void;
/** Enable or disable shuffle. */
export declare function setShuffleEnabled(enabled: boolean): void;
/** Update the HTTP headers used for progress sync POST requests. */
export declare function updateProgressSyncHeaders(headers: Record<string, string>): void;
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
export declare function setBrowseTree(categories: BrowseCategory[]): void;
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
export declare function getBrowseTreeInfo(): BrowseTreeInfo;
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
export declare function sleepAfterTime(seconds: number, options?: {
    fadeOutSeconds?: number;
}): void;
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
export declare function sleepAfterMediaItemAtIndex(index?: number): void;
export type SleepTimerState = {
    type: 'time';
    remainingSeconds: number;
    fadeOutSeconds: number;
} | {
    type: 'mediaItem';
    index: number;
} | null;
/**
 * Returns the current sleep timer state, or `null` if none is active.
 */
export declare function getSleepTimer(): SleepTimerState;
/**
 * Cancels the active sleep timer. If a volume fade is in progress,
 * restores the original volume immediately.
 */
export declare function cancelSleepTimer(): void;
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
export declare function destroy(): void;
//# sourceMappingURL=audio.d.ts.map