"use strict";

/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

export let Event = /*#__PURE__*/function (Event) {
  Event["PlaybackStateChanged"] = "event.playback-state-changed";
  Event["IsPlayingChanged"] = "event.is-playing-changed";
  Event["MediaItemTransition"] = "event.media-item-transition";
  Event["MediaMetadataChanged"] = "event.media-metadata-changed";
  Event["MetadataReceived"] = "event.metadata-received";
  Event["PlaybackError"] = "event.playback-error";
  Event["PlaybackProgressUpdated"] = "event.playback-progress-updated";
  Event["QueueChanged"] = "event.queue-changed";
  /** @deprecated Use registerRemoteHandlers. Removed in 6.0. */
  Event["RemotePlay"] = "event.remote-play";
  /** @deprecated Use registerRemoteHandlers. Removed in 6.0. */
  Event["RemotePause"] = "event.remote-pause";
  /** @deprecated Use registerRemoteHandlers. Removed in 6.0. */
  Event["RemoteNext"] = "event.remote-next";
  /** @deprecated Use registerRemoteHandlers. Removed in 6.0. */
  Event["RemotePrevious"] = "event.remote-previous";
  /** @deprecated Use registerRemoteHandlers. Removed in 6.0. */
  Event["RemoteStop"] = "event.remote-stop";
  /** @deprecated Use registerRemoteHandlers. Removed in 6.0. */
  Event["RemoteSeek"] = "event.remote-seek";
  /** @deprecated Use registerRemoteHandlers. Removed in 6.0. */
  Event["RemoteSkipForward"] = "event.remote-skip-forward";
  /** @deprecated Use registerRemoteHandlers. Removed in 6.0. */
  Event["RemoteSkipBackward"] = "event.remote-skip-backward";
  Event["SleepTimerTriggered"] = "event.sleep-timer-triggered";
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
  Event["BrowseRefreshRequested"] = "event.browse-refresh-requested";
  return Event;
}({});

/**
 * A listener passed to addEventListener. Return a promise for asynchronous work
 * instead of discarding it with `void`: on Android, while the app is backgrounded,
 * the library keeps the process awake until the promise settles, for up to five
 * seconds (30 seconds for BrowseRefreshRequested). The return value is otherwise
 * ignored, including on iOS, web and in the Android foreground.
 * @since 5.12.0
 */

/** Event payloads with a `type` field (Android background handler). */

export * from "./PlaybackStateChanged.js";
export * from "./IsPlayingChanged.js";
export * from "./MediaItemTransition.js";
export * from "./MediaMetadataChanged.js";
export * from "./MetadataReceived.js";
export * from "./RemoteControl.js";
export * from "./PlaybackError.js";
export * from "./PlaybackProgressUpdated.js";
export * from "./QueueChanged.js";
export * from "./SleepTimerTriggered.js";
export * from "./BrowseRefreshRequested.js";
//# sourceMappingURL=index.js.map