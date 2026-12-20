/*
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

package com.doublesymmetry.trackplayer

import android.content.Context
import android.content.ComponentName
import android.os.Bundle
import android.os.Looper
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionToken
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap
import com.google.common.util.concurrent.ListenableFuture
import androidx.media3.session.SessionResult
import androidx.media3.datasource.cache.ContentMetadata
import com.doublesymmetry.trackplayer.models.TrackPlayerMediaItem
import com.doublesymmetry.trackplayer.models.BrowseTree
import com.doublesymmetry.trackplayer.models.MediaHeaders
import com.doublesymmetry.trackplayer.models.LegacyPolicy
import com.doublesymmetry.trackplayer.models.PlayerConfig
import com.doublesymmetry.trackplayer.models.PlaybackErrorEvent
import com.doublesymmetry.trackplayer.models.PlaybackProgressUpdatedEvent
import org.json.JSONObject
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

internal fun addToPlayerAndPrepareIfInitiallyEmpty(
  player: Player,
  addedItemCount: Int,
  add: () -> Unit,
) {
  val shouldPrepare = player.mediaItemCount == 0 && addedItemCount > 0
  add()
  if (shouldPrepare) {
    player.prepare()
  }
}

internal fun resolveExplicitPreloadUri(
  item: ReadableMap,
  resolveUrl: () -> String?,
): String? {
  if (item.hasKey("isLive") && !item.isNull("isLive") && item.getBoolean("isLive")) {
    android.util.Log.d("TrackPlayer", "Skipping preload for live item")
    return null
  }
  return resolveUrl()
}

internal fun storeSetupConfig(context: Context, map: ReadableMap): PlayerConfig {
  val config = PlayerConfig.update(context) { PlayerConfig.fromReadableMap(map).withRemoteControlFrom(it) }
  android.util.Log.d(
    "TrackPlayer",
    "[RNTP-COMMANDS] runId=${NativePlaybackDiagnostics.runId(context) ?: "-"} source=setup " +
      "capabilities=${config.availableCommands.joinToString(",") { it.value }} ${remoteHandlingLogFields(config)}",
  )
  return config
}

class TrackPlayerModule internal constructor(
  private val context: ReactApplicationContext,
  private val connector: (Bundle, MediaController.Listener) -> ListenableFuture<MediaController> = { hints, listener ->
    MediaController.Builder(context, SessionToken(context, ComponentName(context, TrackPlayerPlaybackService::class.java)))
      .setConnectionHints(hints)
      .setListener(listener)
      .buildAsync()
  },
) : NativeTrackPlayerSpec(context) {

  // region Properties

  private val controller = MainThreadMediaController(onConnectionFailure = { message ->
    EventBroker.submit(context, PlaybackErrorEvent("controller-connection-failed", message))
  })
  private var legacyPolicy = LegacyPolicy()
  private val remoteCommands = RemoteCommandRouter(context)
  @Volatile private var invalidated = false

  // endregion

  // region ReactModule

  override fun getName(): String {
    return NAME
  }

  override fun initialize() {
    super.initialize()
    PlayerConfig().load(context)
    BrowseTreeRepository.warmUp(context)
    EventBroker.onReactContextAvailable(context)
  }

  // endregion

  // region Setup

  override fun setupPlayer(map: ReadableMap) {
    if (invalidated) return
    storeSetupConfig(context, map)
    controller.runAfterDestroy {
      if (invalidated) return@runAfterDestroy
      legacyPolicy = LegacyPolicy()
      val connectionOwner = ControllerOwner(context, remoteCommands)
      controller.connect(
        { listener -> connector(connectionOwner.hints, listener) },
        { mc -> updateCommands(mc) },
        { connectionOwner.ready = true },
        { connectionOwner.revoke() },
      )
    }
  }

  private fun updateCommands(mc: MediaController): ListenableFuture<SessionResult> =
    mc.sendCustomCommand(
      SessionCommand(TrackPlayerPlaybackService.COMMAND_UPDATE_COMMANDS, Bundle.EMPTY),
      legacyPolicy.toBundle(),
    )

  // endregion

  // region Playback

  override fun play() {
    controller.enqueue("play") { mc ->
      mc.sendCustomCommand(
        SessionCommand(TrackPlayerPlaybackService.COMMAND_PLAY, Bundle.EMPTY),
        Bundle.EMPTY
      )
    }
  }

  override fun seekToLiveEdge() {
    controller.enqueue("seekToLiveEdge") { mc ->
      mc.sendCustomCommand(
        SessionCommand(TrackPlayerPlaybackService.COMMAND_SEEK_TO_LIVE_EDGE, Bundle.EMPTY),
        Bundle.EMPTY
      )
    }
  }

  override fun pause() {
    controller.enqueue("pause") { mc ->
      mc.sendCustomCommand(
        SessionCommand(TrackPlayerPlaybackService.COMMAND_PAUSE, Bundle.EMPTY),
        Bundle.EMPTY
      )
    }
  }

  override fun stop() {
    controller.enqueue("stop") { mc ->
      mc.sendCustomCommand(
        SessionCommand(TrackPlayerPlaybackService.COMMAND_STOP, Bundle.EMPTY),
        Bundle.EMPTY
      )
    }
  }

  override fun seekTo(position: Double) {
    controller.enqueue("seekTo") { mc ->
      val args = Bundle().apply { putLong("positionMs", (position * 1000).toLong()) }
      mc.sendCustomCommand(
        SessionCommand(TrackPlayerPlaybackService.COMMAND_SEEK_TO, Bundle.EMPTY),
        args
      )
    }
  }

  override fun seekBy(offset: Double) {
    controller.enqueue("seekBy") { mc ->
      val args = Bundle().apply { putDouble("offsetSeconds", offset) }
      mc.sendCustomCommand(
        SessionCommand(TrackPlayerPlaybackService.COMMAND_SEEK_BY, Bundle.EMPTY),
        args
      )
    }
  }

  override fun skipToNext() {
    controller.enqueue("skipToNext") { mc ->
      mc.sendCustomCommand(
        SessionCommand(TrackPlayerPlaybackService.COMMAND_SEEK_TO_NEXT, Bundle.EMPTY),
        Bundle.EMPTY
      )
    }
  }

  override fun skipToPrevious() {
    controller.enqueue("skipToPrevious") { mc ->
      mc.sendCustomCommand(
        SessionCommand(TrackPlayerPlaybackService.COMMAND_SEEK_TO_PREVIOUS, Bundle.EMPTY),
        Bundle.EMPTY
      )
    }
  }

  override fun skipToIndex(index: Double) {
    controller.enqueue("skipToIndex", playerCommand = true) { mc ->
      val idx = index.toInt()
      if (idx in 0 until mc.mediaItemCount) {
        mc.seekTo(idx, 0)
      }
    }
  }

  override fun retry() {
    controller.enqueue("retry", playerCommand = true) { it.prepare() }
  }

  override fun clearCache() {
    Thread(
      { TrackPlayerPlaybackService.clearCache(context) },
      "trackplayer-clear-cache",
    ).start()
  }

  override fun setPlaybackSpeed(speed: Double) {
    controller.enqueue("setPlaybackSpeed", playerCommand = true) { it.setPlaybackSpeed(speed.toFloat()) }
  }

  override fun setPlaybackPitch(pitch: Double) {
    controller.enqueue("setPlaybackPitch", playerCommand = true) { player ->
      val bounded = pitch.toFloat().coerceIn(0.5f, 2f)
      player.setPlaybackParameters(player.playbackParameters.withPitch(bounded))
    }
  }

  override fun setVolume(volume: Double) {
    controller.enqueue("setVolume", playerCommand = true) { it.volume = volume.toFloat().coerceIn(0f, 1f) }
  }

  // endregion

  // region Queue - Set

  override fun setMediaItem(map: ReadableMap) {
    val trackPlayerItem = TrackPlayerMediaItem.fromReadableMap(map)
    controller.enqueue("setMediaItem", playerCommand = true) { mc ->
      mc.setMediaItem(trackPlayerItem.asMediaItem(context))
      mc.prepare()
    }
  }

  override fun setMediaItems(data: ReadableArray, startIndex: Double) {
    val mediaItems = readableArrayToMediaItems(data)
    controller.enqueue("setMediaItems", playerCommand = true) { mc ->
      mc.setMediaItems(mediaItems, startIndex.toInt(), 0)
      mc.prepare()
    }
  }

  // endregion

  // region Queue - Add/Insert

  override fun addMediaItem(map: ReadableMap) {
    val mediaItem = TrackPlayerMediaItem.fromReadableMap(map).asMediaItem(context)
    controller.enqueue("addMediaItem", playerCommand = true) { mc ->
      addToPlayerAndPrepareIfInitiallyEmpty(mc, 1) { mc.addMediaItem(mediaItem) }
    }
  }

  override fun addMediaItems(data: ReadableArray) {
    val mediaItems = readableArrayToMediaItems(data)
    controller.enqueue("addMediaItems", playerCommand = true) { mc ->
      addToPlayerAndPrepareIfInitiallyEmpty(mc, mediaItems.size) { mc.addMediaItems(mediaItems) }
    }
  }

  override fun insertMediaItem(index: Double, map: ReadableMap) {
    val mediaItem = TrackPlayerMediaItem.fromReadableMap(map).asMediaItem(context)
    controller.enqueue("insertMediaItem", playerCommand = true) { mc ->
      addToPlayerAndPrepareIfInitiallyEmpty(mc, 1) { mc.addMediaItem(index.toInt(), mediaItem) }
    }
  }

  override fun insertMediaItems(index: Double, data: ReadableArray) {
    val mediaItems = readableArrayToMediaItems(data)
    controller.enqueue("insertMediaItems", playerCommand = true) { mc ->
      addToPlayerAndPrepareIfInitiallyEmpty(mc, mediaItems.size) {
        mc.addMediaItems(index.toInt(), mediaItems)
      }
    }
  }

  // endregion

  // region Queue - Remove

  override fun removeMediaItem(index: Double) {
    controller.enqueue("removeMediaItem", playerCommand = true) { it.removeMediaItem(index.toInt()) }
  }

  override fun removeMediaItems(fromIndex: Double, toIndex: Double) {
    controller.enqueue("removeMediaItems", playerCommand = true) { it.removeMediaItems(fromIndex.toInt(), toIndex.toInt()) }
  }

  override fun clear() {
    controller.enqueue("clear", playerCommand = true) { it.clearMediaItems() }
  }

  // endregion

  // region Queue - Replace & Reorder

  override fun replaceMediaItem(index: Double, map: ReadableMap) {
    val mediaItem = TrackPlayerMediaItem.fromReadableMap(map).asMediaItem(context)
    controller.enqueue("replaceMediaItem", playerCommand = true) { it.replaceMediaItem(index.toInt(), mediaItem) }
  }

  override fun moveMediaItem(fromIndex: Double, toIndex: Double) {
    controller.enqueue("moveMediaItem", playerCommand = true) { it.moveMediaItem(fromIndex.toInt(), toIndex.toInt()) }
  }

  // endregion

  // region Queue - Update Metadata

  override fun updateMetadata(index: Double, metadata: ReadableMap) {
    controller.enqueue("updateMetadata", playerCommand = true) { mc ->
      val idx = index.toInt()
      if (idx !in 0 until mc.mediaItemCount) return@enqueue

      val existing = mc.getMediaItemAt(idx)
      val oldMeta = existing.mediaMetadata

      val newMeta = MediaMetadata.Builder()
        .populate(oldMeta)
        .apply {
          if (metadata.hasKey("title")) setTitle(metadata.getString("title"))
          if (metadata.hasKey("artist")) setArtist(metadata.getString("artist"))
          if (metadata.hasKey("albumTitle")) setAlbumTitle(metadata.getString("albumTitle"))
          if (metadata.hasKey("artworkUrl")) {
            val art = metadata.getString("artworkUrl")
            setArtworkUri(art?.let { android.net.Uri.parse(it) })
          }
        }
        .build()

      val updated = existing.buildUpon()
        .setMediaMetadata(newMeta)
        .build()

      mc.replaceMediaItem(idx, updated)
    }
  }

  // endregion

  // region State Getters (sync)

  private fun <T> sync(block: (MediaController?) -> T): T {
    if (Looper.myLooper() != Looper.getMainLooper()) {
      val queue = context.nativeModulesMessageQueueThread
      if (queue != null && !queue.isOnThread()) {
        val barrier = FutureTask { Unit }
        if (queue.runOnQueue(barrier)) {
          try {
            barrier.get(100, TimeUnit.MILLISECONDS)
          } catch (_: TimeoutException) {
            // React teardown can discard an already enqueued barrier.
          }
        }
      }
    }
    return controller.sync(block)
  }

  override fun getPlaybackState(): String {
    return sync { mc ->
      if (mc == null) return@sync "idle"
      when (mc.playbackState) {
        Player.STATE_IDLE -> "idle"
        Player.STATE_BUFFERING -> "buffering"
        Player.STATE_READY -> "ready"
        Player.STATE_ENDED -> "ended"
        else -> "idle"
      }
    }
  }

  override fun isPlaying(): Boolean {
    return sync { it?.isPlaying ?: false }
  }

  override fun getProgress(): WritableMap {
    return sync { mc ->
      val map = Arguments.createMap()
      if (mc == null) {
        map.putDouble("position", 0.0)
        map.putDouble("duration", 0.0)
        map.putDouble("buffered", 0.0)
        map.putDouble("cached", 0.0)
      } else {
        val durationMs = mc.duration
        map.putDouble("position", mc.currentPosition / 1000.0)
        map.putDouble("duration", durationMs / 1000.0)
        map.putDouble("buffered", mc.bufferedPosition / 1000.0)

        val cache = TrackPlayerPlaybackService.sharedCache
        val uri = mc.currentMediaItem?.localConfiguration?.uri?.toString()
        if (cache != null && uri != null && durationMs > 0) {
          val contentLength = ContentMetadata.getContentLength(cache.getContentMetadata(uri))
          if (contentLength > 0) {
            val cachedBytes = cache.getCachedBytes(uri, 0, contentLength)
            map.putDouble("cached", (cachedBytes.toDouble() / contentLength) * (durationMs / 1000.0))
          } else {
            map.putDouble("cached", 0.0)
          }
        } else {
          map.putDouble("cached", 0.0)
        }
      }
      map
    }
  }

  override fun getPlaybackSpeed(): Double {
    return sync { it?.playbackParameters?.speed?.toDouble() ?: 1.0 }
  }

  override fun getVolume(): Double {
    return sync { it?.volume?.toDouble() ?: 1.0 }
  }

  override fun getActiveMediaItem(): WritableMap? {
    return sync { mc ->
      val currentItem = mc?.currentMediaItem ?: return@sync null
      TrackPlayerMediaItem.fromMediaItem(currentItem).toWritableMap()
    }
  }

  override fun getActiveMediaItemIndex(): Double? {
    return sync { mc ->
      if (mc == null || mc.mediaItemCount == 0) null
      else mc.currentMediaItemIndex.toDouble()
    }
  }

  override fun getQueue(): WritableArray {
    return sync { mc ->
      val queue = Arguments.createArray()
      if (mc != null) {
        for (i in 0 until mc.mediaItemCount) {
          queue.pushMap(TrackPlayerMediaItem.fromMediaItem(mc.getMediaItemAt(i)).toWritableMap())
        }
      }
      queue
    }
  }

  override fun getRepeatMode(): String {
    return sync { mc ->
      when (mc?.repeatMode) {
        Player.REPEAT_MODE_ONE -> "one"
        Player.REPEAT_MODE_ALL -> "all"
        else -> "off"
      }
    }
  }

  override fun isShuffleEnabled(): Boolean {
    return sync { it?.shuffleModeEnabled ?: false }
  }

  // endregion

  // region Player Options

  override fun setRemoteHandlers(registration: String, commands: ReadableArray) {
    if (invalidated) return
    val keys = (0 until commands.size()).mapNotNull { commands.getString(it) }.toSet()
    remoteCommands.setRegistration(registration, keys)
  }

  override fun acceptRemoteCommand(id: String, registration: String, accept: Boolean): Boolean =
    remoteCommands.accept(id, registration, accept)

  override fun performRemoteDefault(id: String) {
    remoteCommands.performDefault(id) { action ->
      controller.enqueue("performRemoteDefault") { action() }
    }
  }

  override fun consumeRemoteCommand(id: String) = remoteCommands.consume(id)

  override fun setCommands(commands: ReadableMap) {
    PlayerConfig.update(context) { it.withCommands(commands) }
    controller.runAfterDestroy { mc ->
      legacyPolicy = legacyPolicy.withCommands(commands)
      if (mc != null) controller.enqueue("setCommands") { updateCommands(it) }
    }
  }

  override fun setRepeatMode(mode: String) {
    controller.enqueue("setRepeatMode", playerCommand = true) { mc ->
      mc.repeatMode = when (mode) {
        "one" -> Player.REPEAT_MODE_ONE
        "all" -> Player.REPEAT_MODE_ALL
        else -> Player.REPEAT_MODE_OFF
      }
    }
  }

  override fun setShuffleEnabled(enabled: Boolean) {
    controller.enqueue("setShuffleEnabled", playerCommand = true) { it.shuffleModeEnabled = enabled }
  }

  override fun completeHeadlessTask(token: String) {
    EventBroker.completeHeadlessTask(context, token)
  }

  override fun setBrowseTree(categories: ReadableArray) {
    val updatedTree = BrowseTree.fromReadableArray(categories)
    BrowseTreeRepository.update(context, updatedTree)
  }

  override fun getBrowseTreeInfo(): WritableMap {
    val info = BrowseTreeRepository.info(context)
    return Arguments.createMap().apply {
      putBoolean("isEmpty", info.isEmpty)
      putDouble("revision", info.revision.toDouble())
    }
  }

  // endregion

  // region Progress Sync

  override fun updateProgressSyncHeaders(headers: ReadableMap) {
    val newHeaders = mutableMapOf<String, String>()
    val iterator = headers.keySetIterator()
    while (iterator.hasNextKey()) {
      val key = iterator.nextKey()
      headers.getString(key)?.let { newHeaders[key] = it }
    }
    PlayerConfig.update(context) { it.copy(progressSyncHttpHeaders = newHeaders) }

    controller.enqueue("updateProgressSyncHeaders") { mc ->
      mc.sendCustomCommand(
        SessionCommand(TrackPlayerPlaybackService.COMMAND_UPDATE_PROGRESS_SYNC_HEADERS, Bundle.EMPTY),
        Bundle.EMPTY
      )
    }
  }

  // endregion

  // region Sleep Timer

  override fun sleepAfterTime(seconds: Double, fadeOutSeconds: Double) {
    controller.enqueue("sleepAfterTime") { mc ->
      val args = Bundle().apply {
        putDouble("seconds", seconds)
        putDouble("fadeOutSeconds", fadeOutSeconds)
      }
      mc.sendCustomCommand(
        SessionCommand(TrackPlayerPlaybackService.COMMAND_SLEEP_AFTER_TIME, Bundle.EMPTY),
        args
      )
    }
  }

  override fun sleepAfterMediaItemAtIndex(index: Double) {
    controller.enqueue("sleepAfterMediaItemAtIndex") { mc ->
      val args = Bundle().apply { putInt("index", index.toInt()) }
      mc.sendCustomCommand(
        SessionCommand(TrackPlayerPlaybackService.COMMAND_SLEEP_AFTER_MEDIA_ITEM, Bundle.EMPTY),
        args
      )
    }
  }

  override fun getSleepTimer(): WritableMap? {
    val prefs = context.getSharedPreferences(PLAYER_PREFS_NAME, android.content.Context.MODE_PRIVATE)
    val jsonStr = prefs.getString(TrackPlayerPlaybackService.SLEEP_TIMER_STATE_KEY, null) ?: return null
    return try {
      val json = JSONObject(jsonStr)
      val type = json.getString("type")
      val map = Arguments.createMap()
      map.putString("type", type)
      if (type == "time") {
        map.putDouble("remainingSeconds", json.getDouble("remainingSeconds"))
        map.putDouble("fadeOutSeconds", json.getDouble("fadeOutSeconds"))
      } else {
        map.putInt("index", json.getInt("index"))
      }
      map
    } catch (e: Exception) {
      null
    }
  }

  override fun cancelSleepTimer() {
    controller.enqueue("cancelSleepTimer") { mc ->
      mc.sendCustomCommand(
        SessionCommand(TrackPlayerPlaybackService.COMMAND_CANCEL_SLEEP_TIMER, Bundle.EMPTY),
        Bundle.EMPTY
      )
    }
  }

  // endregion

  // region Preloading

  override fun preload(item: ReadableMap, duration: Double) {
    val url = resolveExplicitPreloadUri(item) { extractUrl(item) } ?: return
    controller.enqueue("preload") { mc ->
      val args = Bundle().apply { putString("uri", url) }
      mc.sendCustomCommand(
        SessionCommand(TrackPlayerPlaybackService.COMMAND_PRELOAD, Bundle.EMPTY),
        args
      )
    }
  }

  override fun cancelPreload(item: ReadableMap) {
    val url = extractUrl(item) ?: return
    controller.enqueue("cancelPreload") { mc ->
      val args = Bundle().apply { putString("uri", url) }
      mc.sendCustomCommand(
        SessionCommand(TrackPlayerPlaybackService.COMMAND_CANCEL_PRELOAD, Bundle.EMPTY),
        args
      )
    }
  }

  private fun extractUrl(item: ReadableMap): String? {
    if (!item.hasKey("url")) return null
    val urlValue = item.getDynamic("url")
    val raw = when (urlValue.type) {
      com.facebook.react.bridge.ReadableType.String -> urlValue.asString()
      com.facebook.react.bridge.ReadableType.Map -> item.getMap("url")?.getString("uri")
      else -> null
    } ?: return null
    // Resolve asset:// the same way asMediaItem() does, so preload and the
    // queued playback path point at the exact same resolved URI.
    return TrackPlayerMediaItem.resolveAssetUrl(context, raw)
  }

  // endregion

  // region Destroy

  override fun destroy() {
    remoteCommands.cancel()
    controller.destroy()
    MediaHeaders.clear()
  }

  override fun invalidate() {
    invalidated = true
    remoteCommands.cancel()
    remoteCommands.setRegistration("", emptySet())
    controller.run {
      controller.release()
      legacyPolicy = LegacyPolicy()
      EventBroker.onReactContextDetached(context)
    }
    super.invalidate()
  }

  // endregion

  // region Event Emitter

  override fun addListener(eventType: String?) {
    // No-op on Android
  }

  override fun removeListeners(count: Double) {
    // No-op on Android
  }

  // endregion

  // region Helpers

  private fun readableArrayToMediaItems(data: ReadableArray): List<MediaItem> {
    val mediaItems = mutableListOf<MediaItem>()
    for (i in 0 until data.size()) {
      data.getMap(i)?.let { map ->
        mediaItems.add(TrackPlayerMediaItem.fromReadableMap(map).asMediaItem(context))
      }
    }
    return mediaItems
  }

  // endregion

  companion object {
    const val NAME = "TrackPlayer"
    const val PLAYER_PREFS_NAME = "TrackPlayerPrefs"
  }
}
