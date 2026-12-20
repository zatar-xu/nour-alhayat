/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */
import type { PlayerCommand, RemoteControlHandling, PerCommandHandling } from './PlayerCommand';
export interface PreloadConfig {
    /**
     * Auto-preload next N tracks in queue. Preloading starts when the current
     * item is live, a local file, or fully cached on disk. It also re-evaluates
     * when the queue changes (items added, removed, replaced, or reordered).
     * @default 0 (disabled)
     */
    window?: number;
}
export interface PreloadOptions {
    /**
     * Target duration in seconds. If omitted, preloads the entire file.
     */
    duration?: number;
}
export interface CacheConfig {
    /**
     * Maximum disk cache size in bytes.
     * When the cache exceeds this size, least-recently-used items are evicted.
     * @default 524288000 (500 MB)
     */
    maxSizeBytes?: number;
    /**
     * Preloading configuration. Requires cache to be enabled.
     */
    preloading?: PreloadConfig;
}
export declare const DEFAULT_CACHE_CONFIG: Required<Omit<CacheConfig, 'preloading'>>;
/**
 * Use this as the `cast` receiver app ID to enable Chromecast with Google's
 * Default Media Receiver — no custom receiver registration required.
 */
export declare const DEFAULT_CAST_RECEIVER_APP_ID = "CC1AD845";
/**
 * Where a live item resumes on an explicit Play request.
 * @since 5.7.0
 */
export type LiveResumeBehavior = 'position' | 'live-edge';
/** Defaults for Android-specific config. */
export type TaskRemovedBehavior = 'continue' | 'stop';
export declare const DEFAULT_ANDROID_PLAYER_CONFIG: AndroidPlayerConfig;
export interface AndroidPlayerConfig {
    /** @default 'none' */
    wakeMode: 'none' | 'local' | 'network';
    /** @default false */
    skipSilenceEnabled: boolean;
    /**
     * When the app is removed from recents: `continue` keeps playback; `stop` tears down the service.
     *
     * @platform android
     * @default 'continue'
     * @since 5.4.0
     */
    taskRemovedBehavior?: TaskRemovedBehavior;
    /**
     * Opt in to loading the React Native entry bundle when the Android playback
     * service has no JavaScript runtime and either retains a replayable playback
     * event or receives an eligible media-library root request.
     *
     * RNTP supports the New Architecture with bridgeless enabled only. Bridged
     * Fabric and legacy architecture configurations are unsupported. Cold-start
     * JavaScript boot uses the app's ReactHost, exposed by its Application. If no
     * ReactHost is available, the service logs a warning and skips boot.
     *
     * The entry file must be safe to run headlessly. Keep every service registered
     * there, including {@link registerPlaybackSession}, UI-free through its entire
     * import graph: it must not transitively import the app component, navigation,
     * screens, or UI components. Load the app component only from the
     * `AppRegistry.registerComponent` provider. Otherwise opening the app during a
     * car session can crash the Activity after the headless runtime has started.
     * Module-scope service code must not touch the UI, and `currentActivity` is
     * `null`. Library-root startup excludes this app's own controllers,
     * untrusted third-party browsers, and SystemUI recent-content requests unless
     * Media3 classifies the browser as Android Auto or Android Automotive OS.
     * Root lookup never waits for JavaScript: persisted browse content remains
     * immediately available, and clients are notified only if headless code later
     * publishes a new tree. Neither network completion nor client re-query is
     * guaranteed. Playback-event delivery is also best-effort because the native
     * backlog is bounded. If the bundle fails to load, the app's React Native error
     * policy applies.
     *
     * Publishing browse content for cold start: publish the last-known tree
     * synchronously from {@link registerPlaybackSession} only when
     * `getBrowseTreeInfo().isEmpty` or you have newer content. Fetch fresh content in
     * a listener for {@link Event.BrowseRefreshRequested}, which runs inside a
     * Headless JS task with live timers. Android emits at most one refresh per
     * 15 seconds across all car controllers. In a headless-booted runtime, timers
     * including `setTimeout(0)` stay paused unless a Headless JS task is active,
     * such as during playback-event delivery. React Native's `fetch` resolves
     * through a timer, so async refreshes started from the session stall until a
     * task runs; timers pause again when it finishes.
     *
     * @platform android
     * @default false
     * @since 5.10.0
     */
    autoStartJs?: boolean;
    /**
     * Android notification configuration.
     */
    notification?: {
        channelId: string;
        channelName: string;
        smallIcon: string;
    };
    /**
     * Chromecast receiver app ID. When set, Cast support is enabled and the
     * `<OutputDeviceButton>` / `<CastButton>` will filter for this receiver.
     * Use `DEFAULT_CAST_RECEIVER_APP_ID` for Google's Default Media Receiver
     * (no registration required). Omit to disable Cast entirely.
     */
    cast?: string;
}
/** Defaults for top-level player config. TS is the source of truth. */
export declare const DEFAULT_PLAYER_CONFIG: Required<Omit<PlayerConfig, 'android' | 'cache' | 'progressSync'>> & {
    android: AndroidPlayerConfig;
};
/**
 * Remote control and media-session command configuration (lock screen, notification,
 * Android Auto, and similar surfaces).
 *
 * @remarks
 * This configures **native** behavior. With `handling: 'native'` (default), actions
 * run without JavaScript. Android persists capabilities and skip intervals; handling
 * and per-command handling belong to the current runtime and are never persisted.
 * `handling: 'js'` / `'hybrid'` emit events when a usable runtime exists. Remote
 * commands never start a cold Android runtime; a cold JS-authority command instead
 * executes natively and is not replayed to JavaScript later.
 */
export interface RemoteControlConfig {
    /**
     * Which commands are available in the notification/remote controls and media session.
     * @remarks On Android, SkipBackward takes the Previous position and SkipForward takes the Next
     * position in system media controls. Previous or Next, if enabled, moves to the extra buttons
     * only when a skip button takes its side.
     */
    capabilities: PlayerCommand[];
    /**
     * Who handles remote control button presses.
     * @deprecated Use registerRemoteHandlers. Removed in 6.0.
     * @default 'native'
     * @remarks
     * On Android, handling applies only while this runtime's RNTP controller is connected.
     * System Previous/Next (including notification overflow buttons and media keys) always
     * navigate natively under legacy handling. Item-navigation requests from other controllers
     * can still emit `RemotePrevious` / `RemoteNext` when assigned to JS.
     * On Android, `setupPlayer` resets this setting to `'native'` and clears `perCommandHandling`.
     * Reapply JS or hybrid handling with `setCommands` after Android setup. iOS and web retain
     * handling and per-command handling across setup. Register remote listeners in
     * `registerPlaybackSession`, and handle these events in `registerBackgroundEventHandler` if you use it.
     */
    handling?: RemoteControlHandling;
    /**
     * Per-command handling overrides (only used when handling is 'hybrid').
     * @deprecated Use registerRemoteHandlers. Removed in 6.0.
     */
    perCommandHandling?: PerCommandHandling;
    /**
     * Interval in seconds for the skip-forward button (default: 15).
     * Native handling seeks forward by this amount, and `RemoteSkipForward` events report it as `interval`.
     * A change through `setCommands` applies from the next press.
     * @remarks On Android the interval is whole seconds (a fraction is dropped), a value of 0 or less uses 15,
     * and the notification and lock-screen skip buttons show the number only for 5, 10, 15 or 30 seconds;
     * other intervals show a skip icon without a number.
     */
    forwardInterval?: number;
    /**
     * Interval in seconds for the skip-backward button (default: 15).
     * Native handling seeks back by this amount, and `RemoteSkipBackward` events report it as `interval`.
     * A change through `setCommands` applies from the next press.
     * @remarks On Android the interval is whole seconds (a fraction is dropped), a value of 0 or less uses 15,
     * and the notification and lock-screen skip buttons show the number only for 5, 10, 15 or 30 seconds;
     * other intervals show a skip icon without a number.
     */
    backwardInterval?: number;
}
export interface ProgressSyncConfig {
    intervalSeconds?: number;
    http?: {
        url: string;
        headers?: Record<string, string>;
    };
}
export interface PlayerConfig {
    /**
     * Content type hint for the system. Affects audio routing and focus behavior.
     * - 'music': Standard music playback (default)
     * - 'speech': Spoken content like podcasts/audiobooks
     *
     * On iOS this sets the AVAudioSession mode (.default vs .spokenAudio).
     * On Android this sets AudioAttributes contentType (MUSIC vs SPEECH).
     */
    contentType?: 'music' | 'speech';
    /**
     * Whether the player should automatically pause when audio output is rerouted
     * (e.g. headphones disconnected). Defaults to true.
     */
    handleAudioBecomingNoisy?: boolean;
    /**
     * When `true` (default), ICY/ID3 metadata updates the queued MediaItem and Now Playing.
     * When `false`, only {@link Event.MetadataReceived} is emitted; call {@link updateMetadata} yourself.
     *
     * @default true
     * @since 5.1.0
     */
    autoUpdateMetadataFromStream?: boolean;
    /**
     * How this player's audio coexists with other apps' audio.
     * - 'exclusive' (default): interrupts other apps' audio.
     * - 'mix': plays layered over other apps without interrupting them.
     *
     * On iOS this toggles the AVAudioSession `.mixWithOthers` category option.
     * On Android 'mix' holds no audio focus, so the player won't auto-pause for
     * calls or resume afterwards.
     *
     * @default 'exclusive'
     * @since 5.5.0
     */
    audioMixing?: 'exclusive' | 'mix';
    /**
     * Where an isLive item resumes on an explicit Play request.
     * @default 'position'
     * @since 5.7.0
     */
    liveResumeBehavior?: LiveResumeBehavior;
    /**
     * Enable disk caching and preloading.
     *
     * When set, played audio is written through to a disk cache and the next
     * queue item is automatically preloaded. Previously cached content is served
     * from disk on subsequent plays.
     *
     * On Android this uses Media3's SimpleCache + CacheDataSource.
     * On iOS this uses an AVAssetResourceLoaderDelegate-based streaming cache.
     * On web, caching, `preload`, and `clearCache` are inactive no-ops, and
     * {@link Progress.cached} is always `0`.
     */
    cache?: CacheConfig;
    progressSync?: ProgressSyncConfig;
    android?: Partial<AndroidPlayerConfig>;
}
//# sourceMappingURL=PlayerConfig.d.ts.map