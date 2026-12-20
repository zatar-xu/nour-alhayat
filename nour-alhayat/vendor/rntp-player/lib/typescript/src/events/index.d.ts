/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */
import type { PlaybackStateChangedEvent } from './PlaybackStateChanged';
import type { IsPlayingChangedEvent } from './IsPlayingChanged';
import type { MediaItemTransitionEvent } from './MediaItemTransition';
import type { MediaMetadataChangedEvent } from './MediaMetadataChanged';
import type { MetadataReceivedEvent } from './MetadataReceived';
import type { RemotePlayEvent, RemotePauseEvent, RemoteNextEvent, RemotePreviousEvent, RemoteStopEvent, RemoteSeekEvent, RemoteSkipForwardEvent, RemoteSkipBackwardEvent } from './RemoteControl';
import type { PlaybackErrorEvent } from './PlaybackError';
import type { PlaybackProgressUpdatedEvent } from './PlaybackProgressUpdated';
import type { QueueChangedEvent } from './QueueChanged';
import type { SleepTimerTriggeredEvent } from './SleepTimerTriggered';
import type { BrowseRefreshRequestedEvent } from './BrowseRefreshRequested';
export declare enum Event {
    PlaybackStateChanged = "event.playback-state-changed",
    IsPlayingChanged = "event.is-playing-changed",
    MediaItemTransition = "event.media-item-transition",
    MediaMetadataChanged = "event.media-metadata-changed",
    MetadataReceived = "event.metadata-received",
    PlaybackError = "event.playback-error",
    PlaybackProgressUpdated = "event.playback-progress-updated",
    QueueChanged = "event.queue-changed",
    /** @deprecated Use registerRemoteHandlers. Removed in 6.0. */
    RemotePlay = "event.remote-play",
    /** @deprecated Use registerRemoteHandlers. Removed in 6.0. */
    RemotePause = "event.remote-pause",
    /** @deprecated Use registerRemoteHandlers. Removed in 6.0. */
    RemoteNext = "event.remote-next",
    /** @deprecated Use registerRemoteHandlers. Removed in 6.0. */
    RemotePrevious = "event.remote-previous",
    /** @deprecated Use registerRemoteHandlers. Removed in 6.0. */
    RemoteStop = "event.remote-stop",
    /** @deprecated Use registerRemoteHandlers. Removed in 6.0. */
    RemoteSeek = "event.remote-seek",
    /** @deprecated Use registerRemoteHandlers. Removed in 6.0. */
    RemoteSkipForward = "event.remote-skip-forward",
    /** @deprecated Use registerRemoteHandlers. Removed in 6.0. */
    RemoteSkipBackward = "event.remote-skip-backward",
    SleepTimerTriggered = "event.sleep-timer-triggered",
    /**
     * Emitted when a car browser asks for the library root: the first eligible
     * request per Media3 controller connection on Android, or a CarPlay scene
     * connection on iOS. Refreshes apply to the whole tree. Android emits at most
     * one refresh per 15 seconds across all car controllers; legacy media browsers
     * can request another refresh after that interval on the same connection.
     *
     * Register the listener synchronously inside {@link registerPlaybackSession},
     * before its first await. Fetch fresh content and call {@link setBrowseTree}.
     * Native never waits for the listener, completion is not acknowledged, and the
     * host re-querying after the notification is not guaranteed.
     *
     * On Android the listener runs inside a Headless JS task with a 30 second
     * ceiling, so timers and fetch work. Use a shorter app-owned timeout or
     * AbortSignal and manage latest-wins semantics yourself. Android delivers this
     * event to session listeners even when {@link registerBackgroundEventHandler}
     * is registered.
     *
     * Development warning: "@nour/rntp-player: Event.BrowseRefreshRequested arrived before
     * any listener was registered; register it synchronously inside
     * registerPlaybackSession so it runs inside the headless task"
     *
     * @since 5.10.0
     */
    BrowseRefreshRequested = "event.browse-refresh-requested"
}
export type EventPayloadByEvent = {
    [Event.PlaybackStateChanged]: PlaybackStateChangedEvent;
    [Event.IsPlayingChanged]: IsPlayingChangedEvent;
    [Event.MediaItemTransition]: MediaItemTransitionEvent;
    [Event.MediaMetadataChanged]: MediaMetadataChangedEvent;
    [Event.MetadataReceived]: MetadataReceivedEvent;
    [Event.PlaybackError]: PlaybackErrorEvent;
    [Event.PlaybackProgressUpdated]: PlaybackProgressUpdatedEvent;
    [Event.QueueChanged]: QueueChangedEvent;
    [Event.RemotePlay]: RemotePlayEvent;
    [Event.RemotePause]: RemotePauseEvent;
    [Event.RemoteNext]: RemoteNextEvent;
    [Event.RemotePrevious]: RemotePreviousEvent;
    [Event.RemoteStop]: RemoteStopEvent;
    [Event.RemoteSeek]: RemoteSeekEvent;
    [Event.RemoteSkipForward]: RemoteSkipForwardEvent;
    [Event.RemoteSkipBackward]: RemoteSkipBackwardEvent;
    [Event.SleepTimerTriggered]: SleepTimerTriggeredEvent;
    [Event.BrowseRefreshRequested]: BrowseRefreshRequestedEvent;
};
/**
 * A listener passed to addEventListener. Return a promise for asynchronous work
 * instead of discarding it with `void`: on Android, while the app is backgrounded,
 * the library keeps the process awake until the promise settles, for up to five
 * seconds (30 seconds for BrowseRefreshRequested). The return value is otherwise
 * ignored, including on iOS, web and in the Android foreground.
 * @since 5.12.0
 */
export type PlayerEventListener<T extends Event> = EventPayloadByEvent[T] extends never ? () => unknown : (event: EventPayloadByEvent[T]) => unknown;
type Simplify<T> = {
    [KeyType in keyof T]: T[KeyType];
} & {};
export type EventPayloadByEventWithType = {
    [K in keyof EventPayloadByEvent]: EventPayloadByEvent[K] extends never ? {
        type: K;
    } : Simplify<EventPayloadByEvent[K] & {
        type: K;
    }>;
};
/** Event payloads with a `type` field (Android background handler). */
export type BackgroundEvent = EventPayloadByEventWithType[Exclude<keyof EventPayloadByEventWithType, Event.BrowseRefreshRequested>];
export * from './PlaybackStateChanged';
export * from './IsPlayingChanged';
export * from './MediaItemTransition';
export * from './MediaMetadataChanged';
export * from './MetadataReceived';
export * from './RemoteControl';
export * from './PlaybackError';
export * from './PlaybackProgressUpdated';
export * from './QueueChanged';
export * from './SleepTimerTriggered';
export * from './BrowseRefreshRequested';
//# sourceMappingURL=index.d.ts.map