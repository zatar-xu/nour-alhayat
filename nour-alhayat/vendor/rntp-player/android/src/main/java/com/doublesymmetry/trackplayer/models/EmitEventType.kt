/*
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

package com.doublesymmetry.trackplayer.models

enum class EmitEventType(val value: String) {
  PLAYBACK_STATE_CHANGED("event.playback-state-changed"),
  IS_PLAYING_CHANGED("event.is-playing-changed"),
  MEDIA_ITEM_TRANSITION("event.media-item-transition"),
  MEDIA_METADATA_CHANGED("event.media-metadata-changed"),
  METADATA_RECEIVED("event.metadata-received"),
  PLAYBACK_ERROR("event.playback-error"),
  QUEUE_CHANGED("event.queue-changed"),
  REMOTE_PLAY("event.remote-play"),
  REMOTE_COMMAND("event.remote-command"),
  REMOTE_PAUSE("event.remote-pause"),
  REMOTE_NEXT("event.remote-next"),
  REMOTE_PREVIOUS("event.remote-previous"),
  REMOTE_STOP("event.remote-stop"),
  REMOTE_SEEK("event.remote-seek"),
  REMOTE_SKIP_FORWARD("event.remote-skip-forward"),
  REMOTE_SKIP_BACKWARD("event.remote-skip-backward"),
  PLAYBACK_PROGRESS_UPDATED("event.playback-progress-updated"),
  SLEEP_TIMER_TRIGGERED("event.sleep-timer-triggered"),
  BROWSE_REFRESH_REQUESTED("event.browse-refresh-requested"),
}

interface EmitEvent {
  val type: EmitEventType
  fun pairs(): Array<out Pair<String, Any?>>
}

data class BrowseRefreshRequestedEvent(
  val source: String,
): EmitEvent {
  override val type = EmitEventType.BROWSE_REFRESH_REQUESTED

  override fun pairs(): Array<Pair<String, Any?>> {
    return arrayOf("source" to source)
  }
}

data class PlaybackStateChangedEvent(
  val state: String,
): EmitEvent {
  override val type = EmitEventType.PLAYBACK_STATE_CHANGED

  override fun pairs(): Array<Pair<String, Any>> {
    return arrayOf("state" to state)
  }
}

data class IsPlayingChangedEvent(
  val playing: Boolean,
): EmitEvent {
  override val type = EmitEventType.IS_PLAYING_CHANGED

  override fun pairs(): Array<Pair<String, Any>> {
    return arrayOf("playing" to playing)
  }
}

data class MediaItemTransitionEvent(
  val item: Any?,
  val index: Int,
  val reason: String,
): EmitEvent {
  override val type = EmitEventType.MEDIA_ITEM_TRANSITION

  override fun pairs(): Array<Pair<String, Any>> {
    val result = mutableListOf<Pair<String, Any>>("index" to index, "reason" to reason)
    if (item != null) {
      result.add("item" to item)
    }
    return result.toTypedArray()
  }
}

data class MetadataReceivedEvent(
  val title: String?,
  val artist: String?,
  val albumTitle: String? = null,
  val artworkUri: String? = null,
  val genre: String? = null,
): EmitEvent {
  override val type = EmitEventType.METADATA_RECEIVED

  override fun pairs(): Array<Pair<String, Any>> {
    val result = mutableListOf<Pair<String, Any>>()
    title?.let { result.add("title" to it) }
    artist?.let { result.add("artist" to it) }
    albumTitle?.let { result.add("albumTitle" to it) }
    artworkUri?.let { result.add("artworkUrl" to it) }
    genre?.let { result.add("genre" to it) }
    return result.toTypedArray()
  }
}

/** Effective active-item metadata (Media3 [Player.Listener.onMediaMetadataChanged]). */
data class MediaMetadataChangedEvent(
  val title: String?,
  val artist: String?,
  val albumTitle: String? = null,
  val artworkUri: String? = null,
  val genre: String? = null,
): EmitEvent {
  override val type = EmitEventType.MEDIA_METADATA_CHANGED

  override fun pairs(): Array<Pair<String, Any>> {
    val result = mutableListOf<Pair<String, Any>>()
    title?.let { result.add("title" to it) }
    artist?.let { result.add("artist" to it) }
    albumTitle?.let { result.add("albumTitle" to it) }
    artworkUri?.let { result.add("artworkUrl" to it) }
    genre?.let { result.add("genre" to it) }
    return result.toTypedArray()
  }
}

class QueueChangedEvent : EmitEvent {
  override val type = EmitEventType.QUEUE_CHANGED
  override fun pairs(): Array<Pair<String, Any>> = arrayOf()
}

data class PlaybackErrorEvent(
  val code: String,
  val message: String,
): EmitEvent {
  override val type = EmitEventType.PLAYBACK_ERROR

  override fun pairs(): Array<Pair<String, Any>> {
    return arrayOf("code" to code, "message" to message)
  }
}

data class PlaybackProgressUpdatedEvent(
  val mediaId: String,
  val position: Double,
  val duration: Double,
  val timestamp: Long,
): EmitEvent {
  override val type = EmitEventType.PLAYBACK_PROGRESS_UPDATED

  override fun pairs(): Array<Pair<String, Any>> {
    return arrayOf(
      "mediaId" to mediaId,
      "position" to position,
      "duration" to duration,
      "timestamp" to timestamp.toDouble()
    )
  }
}

data class SleepTimerTriggeredEvent(
  val sleepType: String,
): EmitEvent {
  override val type = EmitEventType.SLEEP_TIMER_TRIGGERED

  override fun pairs(): Array<Pair<String, Any>> {
    return arrayOf("type" to sleepType)
  }
}
