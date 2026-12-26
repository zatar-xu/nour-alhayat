/*
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

package com.doublesymmetry.trackplayer

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Build
import android.os.SystemClock
import android.util.Log
import androidx.annotation.OptIn
import androidx.media3.cast.CastPlayer
import androidx.media3.cast.SessionAvailabilityListener
import androidx.media3.cast.RemoteCastPlayer
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.FlagSet
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Metadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.Player.PositionInfo
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.cache.CacheWriter
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.audio.DefaultAudioSink
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.hls.offline.HlsDownloader
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.source.MediaSource
import java.io.File
import java.util.Collections
import java.util.IdentityHashMap
import androidx.media3.session.CommandButton
import androidx.media3.session.DefaultMediaNotificationProvider
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import androidx.media3.session.MediaSession.ConnectionResult.AcceptedResultBuilder
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import androidx.media3.session.SessionError
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import com.google.common.util.concurrent.SettableFuture
import com.doublesymmetry.trackplayer.extensions.emitEvent
import com.doublesymmetry.trackplayer.models.BrowseTree
import com.doublesymmetry.trackplayer.models.BrowseRefreshRequestedEvent
import com.doublesymmetry.trackplayer.models.EmitEvent
import com.doublesymmetry.trackplayer.models.EmitEventType
import com.doublesymmetry.trackplayer.models.MetadataApplier
import com.doublesymmetry.trackplayer.models.IsPlayingChangedEvent
import com.doublesymmetry.trackplayer.models.MediaItemTransitionEvent
import com.doublesymmetry.trackplayer.models.MediaMetadataChangedEvent
import com.doublesymmetry.trackplayer.models.TrackPlayerCastMediaItemConverter
import com.doublesymmetry.trackplayer.models.TrackPlayerMediaItem
import com.doublesymmetry.trackplayer.models.MetadataReceivedEvent
import com.doublesymmetry.trackplayer.models.PlaybackErrorEvent
import com.doublesymmetry.trackplayer.models.PlaybackStateChangedEvent
import com.doublesymmetry.trackplayer.models.StreamMetadataExtractor
import com.doublesymmetry.trackplayer.models.PlayerCommand
import com.doublesymmetry.trackplayer.models.LegacyPolicy
import com.doublesymmetry.trackplayer.models.PlayerConfig
import com.doublesymmetry.trackplayer.models.LiveResumeBehavior
import com.doublesymmetry.trackplayer.models.RemoteControlHandling
import com.doublesymmetry.trackplayer.models.RemotePlayEvent
import com.doublesymmetry.trackplayer.models.RemotePauseEvent
import com.doublesymmetry.trackplayer.models.RemoteNextEvent
import com.doublesymmetry.trackplayer.models.RemotePreviousEvent
import com.doublesymmetry.trackplayer.models.RemoteStopEvent
import com.doublesymmetry.trackplayer.models.RemoteSeekEvent
import com.doublesymmetry.trackplayer.models.RemoteSkipForwardEvent
import com.doublesymmetry.trackplayer.models.RemoteSkipBackwardEvent
import com.doublesymmetry.trackplayer.models.TaskRemovedBehavior
import com.doublesymmetry.trackplayer.models.WakeMode
import android.os.Handler
import android.os.Looper
import com.doublesymmetry.trackplayer.models.PlaybackProgressUpdatedEvent
import com.doublesymmetry.trackplayer.models.QueueChangedEvent
import com.doublesymmetry.trackplayer.models.SleepTimerTriggeredEvent
import org.json.JSONObject

internal fun emitQueueChangedForTimelineReason(
  reason: Int,
  emit: (QueueChangedEvent) -> Unit,
) {
  if (reason == Player.TIMELINE_CHANGE_REASON_PLAYLIST_CHANGED) {
    emit(QueueChangedEvent())
  }
}

internal fun playbackStateString(playbackState: Int): String {
  return when (playbackState) {
    Player.STATE_IDLE -> "idle"
    Player.STATE_BUFFERING -> "buffering"
    Player.STATE_READY -> "ready"
    Player.STATE_ENDED -> "ended"
    else -> "idle"
  }
}

internal fun mediaItemTransitionEvent(
  mediaItem: MediaItem?,
  index: Int,
  reason: Int,
): MediaItemTransitionEvent {
  val item = if (mediaItem != null) {
    TrackPlayerMediaItem.fromMediaItem(mediaItem).toWritableMap()
  } else {
    null
  }
  val transitionReason = when (reason) {
    Player.MEDIA_ITEM_TRANSITION_REASON_AUTO -> "auto"
    Player.MEDIA_ITEM_TRANSITION_REASON_SEEK -> "seek"
    Player.MEDIA_ITEM_TRANSITION_REASON_REPEAT -> "repeat"
    Player.MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED -> "playlistChanged"
    else -> "playlistChanged"
  }
  return MediaItemTransitionEvent(item, index, transitionReason)
}

internal fun classifyPlaybackError(error: PlaybackException): String {
  return when (error.errorCode) {
    PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED,
    PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT,
    PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW,
    PlaybackException.ERROR_CODE_TIMEOUT,
    PlaybackException.ERROR_CODE_IO_UNSPECIFIED -> "network"

    PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS,
    PlaybackException.ERROR_CODE_IO_FILE_NOT_FOUND,
    PlaybackException.ERROR_CODE_IO_NO_PERMISSION,
    PlaybackException.ERROR_CODE_IO_CLEARTEXT_NOT_PERMITTED,
    PlaybackException.ERROR_CODE_IO_INVALID_HTTP_CONTENT_TYPE,
    PlaybackException.ERROR_CODE_IO_READ_POSITION_OUT_OF_RANGE,
    PlaybackException.ERROR_CODE_PARSING_CONTAINER_MALFORMED,
    PlaybackException.ERROR_CODE_PARSING_MANIFEST_MALFORMED,
    PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED,
    PlaybackException.ERROR_CODE_PARSING_MANIFEST_UNSUPPORTED,
    PlaybackException.ERROR_CODE_DRM_UNSPECIFIED,
    PlaybackException.ERROR_CODE_DRM_SCHEME_UNSUPPORTED,
    PlaybackException.ERROR_CODE_DRM_PROVISIONING_FAILED,
    PlaybackException.ERROR_CODE_DRM_CONTENT_ERROR,
    PlaybackException.ERROR_CODE_DRM_LICENSE_ACQUISITION_FAILED,
    PlaybackException.ERROR_CODE_DRM_DISALLOWED_OPERATION,
    PlaybackException.ERROR_CODE_DRM_SYSTEM_ERROR,
    PlaybackException.ERROR_CODE_DRM_DEVICE_REVOKED,
    PlaybackException.ERROR_CODE_DRM_LICENSE_EXPIRED -> "source"

    PlaybackException.ERROR_CODE_DECODER_INIT_FAILED,
    PlaybackException.ERROR_CODE_DECODER_QUERY_FAILED,
    PlaybackException.ERROR_CODE_DECODING_FAILED,
    PlaybackException.ERROR_CODE_DECODING_FORMAT_EXCEEDS_CAPABILITIES,
    PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED,
    PlaybackException.ERROR_CODE_DECODING_RESOURCES_RECLAIMED,
    PlaybackException.ERROR_CODE_AUDIO_TRACK_INIT_FAILED,
    PlaybackException.ERROR_CODE_AUDIO_TRACK_WRITE_FAILED,
    PlaybackException.ERROR_CODE_AUDIO_TRACK_OFFLOAD_INIT_FAILED,
    PlaybackException.ERROR_CODE_AUDIO_TRACK_OFFLOAD_WRITE_FAILED -> "renderer"

    else -> "unknown"
  }
}

private fun seekByOffset(player: Player, offsetMs: Long) {
  var positionMs = player.currentPosition + offsetMs
  val durationMs = player.duration
  if (durationMs != C.TIME_UNSET) positionMs = minOf(positionMs, durationMs)
  player.seekTo(maxOf(positionMs, 0L))
}

internal fun remoteHandlingLogFields(config: PlayerConfig, policy: LegacyPolicy = LegacyPolicy()): String = buildString {
  append("handling=").append(policy.remoteControlHandling.name.lowercase())
  if (policy.remoteControlHandling == RemoteControlHandling.HYBRID) {
    append(" perCommand=")
    append(policy.perCommandHandling.toSortedMap().entries.joinToString(",") { "${it.key}:${it.value.name.lowercase()}" })
  }
  append(" seekBackMs=").append(config.seekBackIncrementMs)
    .append(" seekForwardMs=").append(config.seekForwardIncrementMs)
}

class TrackPlayerPlaybackService: MediaLibraryService(), MediaLibraryService.MediaLibrarySession.Callback {
  private var mediaSession: MediaLibraryService.MediaLibrarySession? = null
  private var playbackStartRequested = false
  private var playbackStartId: Int? = null
  private val playbackStartControllers = Collections.newSetFromMap(
    IdentityHashMap<MediaSession.ControllerInfo, Boolean>(),
  )
  private val onBrowseTreeCommitted: (List<Pair<String, Int>>) -> Unit = { changes ->
    mediaSession?.let { session ->
      changes.forEach { (parentId, count) ->
        session.notifyChildrenChanged(parentId, count, null)
        Log.d(
          "TrackPlayer",
          "[RNTP-BROWSE] notified runId=${NativePlaybackDiagnostics.runId(this) ?: "-"} " +
            "parent=$parentId count=$count",
        )
      }
    }
  }
  private val sessionPlayerListeners = Collections.newSetFromMap(
    IdentityHashMap<Player.Listener, Boolean>(),
  )
  internal var playerConfig: PlayerConfig? = null
    set(value) {
      val previous = field
      field = value
      if (previous != null && value != null) announceSeekIncrementChanges(previous, value)
    }
  internal var legacyPolicy = LegacyPolicy()
  private var legacyOwner: Pair<MediaSession.ControllerInfo, ControllerOwner>? = null
  private var latestOwnerGeneration = 0L
  private var outputEpoch = 0L
  private val remotePlayerCommands = IdentityHashMap<MediaSession.ControllerInfo, ArrayDeque<Int>>()
  private val playPreparations = IdentityHashMap<MediaSession.ControllerInfo?, MutableList<() -> Boolean>>()
  private val remoteCommandHandler = Handler(Looper.getMainLooper())
  private val castAvailability = object : SessionAvailabilityListener {
    override fun onCastSessionAvailable() = advanceOutputEpoch()
    override fun onCastSessionUnavailable() = advanceOutputEpoch()
  }
  private val pendingPlayerCommands = Collections.newSetFromMap(IdentityHashMap<MediaSession.ControllerInfo, Boolean>())
  private val commandWaiters = IdentityHashMap<MediaSession.ControllerInfo, SettableFuture<SessionResult>>()
  private var simpleCache: SimpleCache? = null
  private var exoPlayer: ExoPlayer? = null
  internal var castPlayer: CastPlayer? = null
  internal var activePlayer: Player? = null
  private val livePositionGuard = LivePositionGuard()
  private var progressSyncTimer: java.util.Timer? = null
  private var progressSyncExecutor: java.util.concurrent.ExecutorService? = null

  private var sleepTimerController: SleepTimerController? = null
  private var sleepTimer: java.util.Timer? = null

  // Last stream metadata event for the current item; cleared on item transition.
  private var lastStreamMetadata: MetadataReceivedEvent? = null
  private var lastMediaMetadata: MediaMetadataChangedEvent? = null
  private val browseRefreshControllers = Collections.newSetFromMap(
    IdentityHashMap<MediaSession.ControllerInfo, Boolean>(),
  )

  private val activePreloads = java.util.concurrent.ConcurrentHashMap<String, java.util.concurrent.Future<*>>()
  private val preloadExecutor = java.util.concurrent.Executors.newFixedThreadPool(2)

  internal fun emitMediaMetadataChanged(
    mediaMetadata: MediaMetadata,
    emit: (MediaMetadataChangedEvent) -> Unit,
  ) {
    val event = MediaMetadataChangedEvent(
      title = mediaMetadata.title?.toString(),
      artist = mediaMetadata.artist?.toString(),
      albumTitle = mediaMetadata.albumTitle?.toString(),
      artworkUri = mediaMetadata.artworkUri?.toString(),
      genre = mediaMetadata.genre?.toString(),
    )
    if (event.title == null && event.artist == null && event.albumTitle == null
      && event.artworkUri == null && event.genre == null) return
    if (event == lastMediaMetadata) return
    lastMediaMetadata = event
    emit(event)
  }

  @OptIn(UnstableApi::class)
  override fun onCreate() {
    super.onCreate()
    setListener(object : MediaSessionService.Listener {
      override fun onForegroundServiceStartNotAllowedException() {
        cancelPlaybackStart()
      }
    })
    BrowseTreeRepository.warmUp(this)

    playerConfig = PlayerConfig().load(this)
    val config = playerConfig ?: PlayerConfig()

    val audioAttributes = AudioAttributes.Builder()
      .setUsage(C.USAGE_MEDIA)
      .setContentType(
        if (config.contentType == "speech") C.AUDIO_CONTENT_TYPE_SPEECH
        else C.AUDIO_CONTENT_TYPE_MUSIC
      )
      .build()

    val httpFactory = HeaderInjectingDataSourceFactory(
      DefaultHttpDataSource.Factory()
    )
    val upstreamFactory: DataSource.Factory = DefaultDataSource.Factory(this, httpFactory)

    val mediaSourceFactory: MediaSource.Factory = config.cacheMaxSizeBytes?.let { maxBytes ->
      val cacheDir = File(cacheDir, CACHE_DIRECTORY_NAME)
      val evictor = LeastRecentlyUsedCacheEvictor(maxBytes)
      val cache = synchronized(cacheLifecycleLock) {
        SimpleCache(cacheDir, evictor).also {
          simpleCache = it
          sharedCache = it
        }
      }
      val cacheDataSourceFactory = CacheDataSource.Factory()
        .setCache(cache)
        .setUpstreamDataSourceFactory(upstreamFactory)
      // Live streams bypass the cache (their ephemeral segments would only churn
      // the LRU); non-live tracks read/write through it. When caching is off,
      // every track uses the bare upstream factory and no routing is needed.
      LivenessRoutingMediaSourceFactory(
        cachedFactory = DefaultMediaSourceFactory(cacheDataSourceFactory),
        uncachedFactory = DefaultMediaSourceFactory(upstreamFactory)
      )
    } ?: DefaultMediaSourceFactory(upstreamFactory)

    val pcmProcessor = NourPcmBridgeAudioProcessor()
    val audioSink = DefaultAudioSink.Builder(this)
      // Custom PCM processors are bypassed by audio offload/passthrough. Keep
      // the same decoded PCM path so JUCE mixer changes always reach output.
      .setOffloadMode(DefaultAudioSink.OFFLOAD_MODE_DISABLED)
      .setEnableFloatOutput(false)
      .setAudioProcessors(arrayOf(pcmProcessor))
      .build()
    // Media3 1.11 no longer exposes ExoPlayer.Builder.setAudioSink. Inject the
    // same sink through the renderer factory so the RNTP session remains the
    // single playback path and the PCM processor is still on the real output.
    val renderersFactory = object : DefaultRenderersFactory(this) {
      override fun buildAudioSink(
        context: Context,
        enableFloatOutput: Boolean,
        enableAudioOutputPlaybackParams: Boolean,
      ): AudioSink = audioSink
    }
    val built = ExoPlayer.Builder(this, renderersFactory)
      .setMediaSourceFactory(LiveRefreshMediaSourceFactory(mediaSourceFactory))
      .setAudioAttributes(audioAttributes, config.audioMixing != "mix")
      .setHandleAudioBecomingNoisy(config.handleAudioBecomingNoisy)
      .setWakeMode(
        when (config.wakeMode) {
          WakeMode.NONE -> C.WAKE_MODE_NONE
          WakeMode.LOCAL -> C.WAKE_MODE_LOCAL
          WakeMode.NETWORK -> C.WAKE_MODE_NETWORK
        }
      )
      .setSkipSilenceEnabled(config.skipSilenceEnabled)
      .build()
    exoPlayer = built

    if (config.preloadWindow > 0 && config.cacheMaxSizeBytes != null) {
      built.preloadConfiguration = ExoPlayer.PreloadConfiguration(
        /* targetPreloadDurationUs= */ Long.MAX_VALUE  // Full file for auto preloading
      )
    }

    // If Cast is enabled, wrap ExoPlayer inside CastPlayer — Media3 automatically
    // routes playback to the Chromecast when a session is active, and back to
    // ExoPlayer when it ends. No manual player swapping needed.
    val activePlayer: Player = config.castReceiverAppId?.let { appId ->
      android.util.Log.d("TrackPlayer", "Cast enabled (appId=$appId), building CastPlayer")
      try {
        val remoteCastPlayer = RemoteCastPlayer.Builder(this)
          .setMediaItemConverter(TrackPlayerCastMediaItemConverter())
          .build()
        CastPlayer.Builder(this)
          .setLocalPlayer(built)
          .setRemotePlayer(remoteCastPlayer)
          .build()
          .also {
            castPlayer = it
            it.setSessionAvailabilityListener(castAvailability)
            android.util.Log.d(
              "TrackPlayer",
              "CastPlayer created, isCastSessionAvailable=${it.isCastSessionAvailable()}",
            )
          }
      } catch (e: Exception) {
        android.util.Log.e("TrackPlayer", "Cast setup failed — ensure OPTIONS_PROVIDER_CLASS_NAME is set in AndroidManifest.xml", e)
        null
      }
    } ?: built.also { android.util.Log.d("TrackPlayer", "Cast disabled, using ExoPlayer only") }

    this.activePlayer = activePlayer

    val controller = SleepTimerController(activePlayer)
    sleepTimerController = controller
    controller.onTriggered = { type ->
      this@TrackPlayerPlaybackService.emitEvent(SleepTimerTriggeredEvent(type))
      if (type == "mediaItem") {
        // Defer pause to next run loop — calling during transition gets overridden
        Handler(Looper.getMainLooper()).post { activePlayer.pause() }
      }
    }
    controller.onStateChanged = { persistSleepTimerState() }

    activePlayer.addListener(object : Player.Listener {
      override fun onIsPlayingChanged(isPlaying: Boolean) {
        if (isPlaying) startProgressSyncTimer() else stopProgressSyncTimer(fireFinalTick = true)
        this@TrackPlayerPlaybackService.emitEvent(IsPlayingChangedEvent(isPlaying))
      }

      override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
        livePositionGuard.onMediaItemTransition(activePlayer)
        lastMediaMetadata = null
        val currentIndex = activePlayer.currentMediaItemIndex
        sleepTimerController?.handleItemTransition(currentIndex)
        lastStreamMetadata = null
        this@TrackPlayerPlaybackService.emitEvent(
          mediaItemTransitionEvent(mediaItem, currentIndex, reason)
        )
      }

      override fun onPlaybackStateChanged(playbackState: Int) {
        if (playbackState == Player.STATE_ENDED || isPlaybackOngoing) cancelPlaybackStart()
        this@TrackPlayerPlaybackService.emitEvent(
          PlaybackStateChangedEvent(playbackStateString(playbackState))
        )
      }

      override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
        if (!playWhenReady || isPlaybackOngoing) cancelPlaybackStart()
      }

      override fun onPositionDiscontinuity(
        oldPosition: PositionInfo,
        newPosition: PositionInfo,
        reason: Int,
      ) {
        livePositionGuard.onPositionDiscontinuity(activePlayer)
      }

      override fun onPlayerError(error: PlaybackException) {
        cancelPlaybackStart()
        this@TrackPlayerPlaybackService.emitEvent(
          PlaybackErrorEvent(
            code = classifyPlaybackError(error),
            message = error.message ?: "Unknown playback error",
          )
        )
      }

      override fun onMediaMetadataChanged(mediaMetadata: MediaMetadata) {
        this@TrackPlayerPlaybackService.emitMediaMetadataChanged(mediaMetadata) {
          this@TrackPlayerPlaybackService.emitEvent(it)
        }
      }

      override fun onTimelineChanged(timeline: androidx.media3.common.Timeline, reason: Int) {
        if (timeline.isEmpty) cancelPlaybackStart()
        if (sleepTimerController?.sleepTimerType == "mediaItem" && (activePlayer?.mediaItemCount ?: 0) == 0) {
          sleepTimerController?.cancelInternal(restoreVolume = false)
        }
        emitQueueChangedForTimelineReason(reason) {
          this@TrackPlayerPlaybackService.emitEvent(it)
        }
      }

      // MediaController does not forward onMetadata; handle ICY/ID3 stream metadata here.
      override fun onMetadata(metadata: Metadata) {
        val event = StreamMetadataExtractor.extract(metadata) ?: return
        if (event == lastStreamMetadata) return
        lastStreamMetadata = event
        this@TrackPlayerPlaybackService.emitEvent(event)
        if (playerConfig?.autoUpdateMetadataFromStream == true) {
          activePlayer?.let { MetadataApplier.applyToCurrentMediaItem(it, event) }
        }
      }
    })
    val player = createForwardingPlayer(activePlayer)

    val sessionActivityIntent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val sessionActivity = sessionActivityIntent?.let {
      PendingIntent.getActivity(
        this, 0, it,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    }

    mediaSession = MediaLibraryService.MediaLibrarySession.Builder(this, player, this)
      .apply { sessionActivity?.let { setSessionActivity(it) } }
      .setMediaButtonPreferences(mediaButtonPreferencesFor(config))
      .build()

    BrowseTreeRepository.onCommitted = onBrowseTreeCommitted
    setupNotificationProvider(config)
  }

  @OptIn(UnstableApi::class)
  internal fun createForwardingPlayer(player: Player): Player {
    return object : ForwardingPlayer(player) {
      override fun addListener(listener: Player.Listener) {
        super.addListener(listener)
        sessionPlayerListeners.add(listener)
      }

      override fun removeListener(listener: Player.Listener) {
        super.removeListener(listener)
        sessionPlayerListeners.remove(listener)
      }

      override fun getCurrentPosition(): Long = livePositionGuard.reportedPositionMs(player)

      override fun setMediaItems(mediaItems: List<MediaItem>, resetPosition: Boolean) {
        clearEndedPlayIntent()
        super.setMediaItems(mediaItems, resetPosition)
      }

      override fun setMediaItems(mediaItems: List<MediaItem>, startIndex: Int, startPositionMs: Long) {
        clearEndedPlayIntent()
        super.setMediaItems(mediaItems, startIndex, startPositionMs)
      }

      private fun clearEndedPlayIntent() {
        val requester = mediaSession?.controllerForCurrentRequest ?: return
        if (ControllerOwner.from(requester.connectionHints) == null &&
          player.playbackState == Player.STATE_ENDED && legacyOwner?.second?.remoteCommands?.handles("play") == true) {
          player.playWhenReady = false
        }
      }

      override fun play() {
        consumeRemotePlayerCommand(Player.COMMAND_PLAY_PAUSE)
        val preparations = playPreparations.remove(mediaSession?.controllerForCurrentRequest)
        handleRemoteCommand(PlayerCommand.PLAY_PAUSE, RemotePlayEvent()) {
          if (preparations?.all { it() } != false) handlePlay(player)
        }
      }

      override fun prepare() {
        if (!deferPlayPreparation(Player.COMMAND_PREPARE) {
          if (player.playbackState == Player.STATE_IDLE) super.prepare()
        }) super.prepare()
      }

      override fun setPlayWhenReady(playWhenReady: Boolean) {
        consumeRemotePlayerCommand(Player.COMMAND_PLAY_PAUSE)
        val nativeAction = {
          if (playWhenReady) requestPlaybackStart() else cancelPlaybackStart()
          player.playWhenReady = playWhenReady
        }
        val controller = mediaSession?.controllerForCurrentRequest
        if (controller != null && ControllerOwner.from(controller.connectionHints) == null) {
          handleRemoteCommand(PlayerCommand.PLAY_PAUSE,
            if (playWhenReady) RemotePlayEvent() else RemotePauseEvent(), allowLegacy = false, nativeAction)
        } else nativeAction()
      }

      override fun pause() {
        consumeRemotePlayerCommand(Player.COMMAND_PLAY_PAUSE)
        handleRemoteCommand(PlayerCommand.PLAY_PAUSE, RemotePauseEvent()) {
          super.pause()
        }
      }

      override fun stop() {
        handleRemoteCommand(PlayerCommand.STOP, RemoteStopEvent()) {
          handleStop(player)
        }
      }

      override fun seekTo(positionMs: Long) {
        handleRemoteCommand(PlayerCommand.SEEK, RemoteSeekEvent(positionMs / 1000.0)) {
          super.seekTo(positionMs)
          livePositionGuard.onSeek(player)
        }
      }

      override fun seekTo(mediaItemIndex: Int, positionMs: Long) {
        super.seekTo(mediaItemIndex, positionMs)
        livePositionGuard.onSeek(player)
      }

      override fun seekToDefaultPosition() {
        val seek = {
          super.seekToDefaultPosition()
          livePositionGuard.onSeek(player)
        }
        if (!deferPlayPreparation(Player.COMMAND_SEEK_TO_DEFAULT_POSITION) {
          if (player.playbackState == Player.STATE_ENDED) seek()
        }) seek()
      }

      override fun seekToDefaultPosition(mediaItemIndex: Int) {
        super.seekToDefaultPosition(mediaItemIndex)
        livePositionGuard.onSeek(player)
      }

      override fun seekToNextMediaItem() {
        handleRemoteCommand(PlayerCommand.NEXT, RemoteNextEvent()) {
          super.seekToNextMediaItem()
          livePositionGuard.onSeek(player)
        }
      }

      override fun seekToNext() {
        handleRemoteCommand(PlayerCommand.NEXT, RemoteNextEvent(), allowLegacy = false) {
          super.seekToNext()
          livePositionGuard.onSeek(player)
        }
      }

      override fun seekToPreviousMediaItem() {
        handleRemoteCommand(PlayerCommand.PREVIOUS, RemotePreviousEvent()) {
          super.seekToPreviousMediaItem()
          livePositionGuard.onSeek(player)
        }
      }

      override fun seekToPrevious() {
        handleRemoteCommand(PlayerCommand.PREVIOUS, RemotePreviousEvent(), allowLegacy = false) {
          super.seekToPrevious()
          livePositionGuard.onSeek(player)
        }
      }

      override fun getSeekForwardIncrement(): Long = (playerConfig ?: PlayerConfig()).seekForwardIncrementMs

      override fun getSeekBackIncrement(): Long = (playerConfig ?: PlayerConfig()).seekBackIncrementMs

      override fun seekForward() {
        val incrementMs = seekForwardIncrement
        handleRemoteCommand(PlayerCommand.SKIP_FORWARD, RemoteSkipForwardEvent(incrementMs / 1000.0)) {
          seekByOffset(player, incrementMs)
          livePositionGuard.onSeek(player)
        }
      }

      override fun seekBack() {
        val incrementMs = seekBackIncrement
        handleRemoteCommand(PlayerCommand.SKIP_BACKWARD, RemoteSkipBackwardEvent(incrementMs / 1000.0)) {
          seekByOffset(player, -incrementMs)
          livePositionGuard.onSeek(player)
        }
      }
    }
  }

  @OptIn(UnstableApi::class)
  private fun setupNotificationProvider(config: PlayerConfig) {
    val channelId = config.notificationChannelId ?: return
    val channelName = config.notificationChannelName ?: channelId

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(channelId, channelName, NotificationManager.IMPORTANCE_LOW)
      val nm = getSystemService(NotificationManager::class.java)
      nm.createNotificationChannel(channel)
    }

    val provider = DefaultMediaNotificationProvider.Builder(this)
      .setChannelId(channelId)
      .build()

    config.notificationSmallIcon?.let { iconName ->
      val iconRes = resources.getIdentifier(iconName, "drawable", packageName)
      if (iconRes != 0) {
        provider.setSmallIcon(iconRes)
      }
    }

    setMediaNotificationProvider(provider)
  }

  override fun onGetSession(
    controllerInfo: MediaSession.ControllerInfo
  ): MediaLibraryService.MediaLibrarySession? = mediaSession

  @OptIn(UnstableApi::class)
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val result = super.onStartCommand(intent, flags, startId)
    if (intent?.action != ACTION_START_PLAYBACK) {
      if (isPlaybackOngoing) cancelPlaybackStart()
      return result
    }

    playbackStartId = startId
    val player = activePlayer
    if (isPlaybackOngoing || (!playbackStartRequested && playbackStartControllers.isEmpty())
      || (playbackStartRequested && (player == null || !player.playWhenReady
        || player.playerError != null || player.currentTimeline.isEmpty
        || player.playbackState == Player.STATE_ENDED))) {
      cancelPlaybackStart()
    }
    return START_NOT_STICKY
  }

  @OptIn(UnstableApi::class)
  private fun requestPlaybackStart(controller: MediaSession.ControllerInfo? = null) {
    if (isPlaybackOngoing) return

    if (!playbackStartRequested && playbackStartControllers.isEmpty()) {
      try {
        if (startService(Intent(this, javaClass).setAction(ACTION_START_PLAYBACK)) == null) return
      } catch (error: IllegalStateException) {
        Log.w("TrackPlayer", "Unable to retain service for playback", error)
        return
      }
    }
    if (controller == null) playbackStartRequested = true else playbackStartControllers.add(controller)
  }

  private fun cancelPlaybackStart() {
    playbackStartRequested = false
    playbackStartControllers.clear()
    playbackStartId?.let { stopSelfResult(it) }
    playbackStartId = null
  }

  @OptIn(UnstableApi::class)
  override fun onTaskRemoved(rootIntent: Intent?) {
    val config = playerConfig ?: PlayerConfig().load(this)
    if (config.taskRemovedBehavior == TaskRemovedBehavior.STOP) {
      stopForTaskRemoved()
      return
    }
    val player = mediaSession?.player ?: return
    if (!player.playWhenReady
      || player.mediaItemCount == 0
      || player.playbackState == Player.STATE_ENDED) {
      pauseAllPlayersAndStopSelf()
    }
  }

  @OptIn(UnstableApi::class)
  private fun stopForTaskRemoved() {
    mediaSession?.player?.clearMediaItems()
    pauseAllPlayersAndStopSelf()
  }

  override fun onDestroy() {
    legacyOwner?.second?.let { it.remoteCommands?.cancel(it) }
    if (BrowseTreeRepository.onCommitted === onBrowseTreeCommitted) {
      BrowseTreeRepository.onCommitted = null
    }
    mediaSession?.run {
      player.release()
      release()
      mediaSession = null
    }
    activePlayer = null
    livePositionGuard.clear()
    // Release exoPlayer explicitly when Cast is active (CastPlayer may not own it).
    exoPlayer?.release()
    exoPlayer = null
    castPlayer = null
    synchronized(cacheLifecycleLock) {
      simpleCache?.release()
      simpleCache = null
      sharedCache = null
    }
    sleepTimerController?.cancelInternal(restoreVolume = false)
    sleepTimerController = null
    sleepTimer?.cancel()
    sleepTimer = null
    activePreloads.values.forEach { it.cancel(true) }
    activePreloads.clear()
    preloadExecutor.shutdownNow()
    stopProgressSyncTimer(fireFinalTick = false)
    progressSyncExecutor?.shutdown()
    progressSyncExecutor = null
    super.onDestroy()
  }

  // region MediaLibrarySession.Callback

  @OptIn(UnstableApi::class)
  override fun onConnect(
    session: MediaSession,
    controller: MediaSession.ControllerInfo
  ): MediaSession.ConnectionResult {
    val config = PlayerConfig().load(this)
    playerConfig = config

    val own = ControllerOwner.from(controller.connectionHints) != null
    // Media3 completes onConnect before notifying the controller; legacy disconnects are not reliable.
    if (!own && !session.isMediaNotificationController(controller) &&
      controller.controllerVersion != MediaSession.ControllerInfo.LEGACY_CONTROLLER_VERSION) {
      requestPlaybackStart(controller)
    }

    if (session.isMediaNotificationController(controller)) {
      syncMediaButtonPreferences(session, config)
      logRemoteCommands("notification-connect", config, session)
    }

    return AcceptedResultBuilder(session)
      .setAvailableSessionCommands(buildSessionCommands())
      .setAvailablePlayerCommands(buildPlayerCommands(config))
      .build()
  }

  override fun onCustomCommand(
    session: MediaSession,
    controller: MediaSession.ControllerInfo,
    customCommand: SessionCommand,
    args: Bundle
  ): ListenableFuture<SessionResult> {
    when (customCommand.customAction) {
      COMMAND_AWAIT_PLAYER_COMMANDS -> {
        return if (pendingPlayerCommands.contains(controller)) {
          commandWaiters.getOrPut(controller) { SettableFuture.create() }
        } else {
          Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
        }
      }
      COMMAND_UPDATE_COMMANDS -> {
        val owner = ControllerOwner.from(controller.connectionHints)
        if (owner != null && owner.generation >= latestOwnerGeneration &&
          session.connectedControllers.any { it === controller }) {
          latestOwnerGeneration = owner.generation
          legacyOwner = controller to owner
          legacyPolicy = LegacyPolicy.fromBundle(args)
          owner.remoteCommands?.bind(owner, this, outputEpoch)
        }
        val config = PlayerConfig().load(this)
        playerConfig = config
        val playerCommands = buildPlayerCommands(config)
        val sessionCommands = buildSessionCommands()
        syncMediaButtonPreferences(session, config)
        for (connectedController in session.connectedControllers) {
          session.setAvailableCommands(connectedController, sessionCommands, playerCommands)
        }
        logRemoteCommands("update", config, session)
        return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
      }
      COMMAND_UPDATE_PROGRESS_SYNC_HEADERS -> {
        playerConfig = PlayerConfig().load(this)
        return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
      }
      COMMAND_PLAY -> {
        activePlayer?.let(::handlePlay)
        return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
      }
      COMMAND_SEEK_TO_LIVE_EDGE -> {
        activePlayer?.let {
          LiveEdgeController.seekToLiveEdge(it, currentPlaybackRoute())
          livePositionGuard.onSeek(it)
        }
        return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
      }
      COMMAND_PAUSE -> {
        activePlayer?.pause()
        return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
      }
      COMMAND_STOP -> {
        activePlayer?.let(::handleStop)
        return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
      }
      COMMAND_SEEK_TO -> {
        val positionMs = args.getLong("positionMs")
        activePlayer?.let {
          it.seekTo(positionMs)
          livePositionGuard.onSeek(it)
        }
        return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
      }
      COMMAND_SEEK_BY -> {
        val offsetSeconds = args.getDouble("offsetSeconds")
        val currentPosition = activePlayer?.currentPosition ?: 0L
        val newPosition = currentPosition + (offsetSeconds * 1000).toLong()
        activePlayer?.let {
          it.seekTo(newPosition)
          livePositionGuard.onSeek(it)
        }
        return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
      }
      COMMAND_SEEK_TO_NEXT -> {
        activePlayer?.let {
          it.seekToNextMediaItem()
          livePositionGuard.onSeek(it)
        }
        return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
      }
      COMMAND_SEEK_TO_PREVIOUS -> {
        activePlayer?.let {
          it.seekToPreviousMediaItem()
          livePositionGuard.onSeek(it)
        }
        return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
      }
      COMMAND_SLEEP_AFTER_TIME -> {
        val seconds = args.getDouble("seconds")
        val fadeOutSeconds = args.getDouble("fadeOutSeconds")
        sleepTimerController?.sleepAfterTime(seconds, fadeOutSeconds)
        if (seconds > 0) startSleepCountdownTimer()
        return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
      }
      COMMAND_SLEEP_AFTER_MEDIA_ITEM -> {
        val index = args.getInt("index")
        sleepTimerController?.sleepAfterMediaItemAtIndex(index)
        return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
      }
      COMMAND_CANCEL_SLEEP_TIMER -> {
        sleepTimerController?.cancel()
        sleepTimer?.cancel()
        sleepTimer = null
        return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
      }
      COMMAND_PRELOAD -> {
        val uri = args.getString("uri") ?: return Futures.immediateFuture(SessionResult(SessionResult.RESULT_ERROR_UNKNOWN))
        preloadUri(uri)
        return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
      }
      COMMAND_CANCEL_PRELOAD -> {
        val uri = args.getString("uri") ?: return Futures.immediateFuture(SessionResult(SessionResult.RESULT_ERROR_UNKNOWN))
        cancelPreloadUri(uri)
        return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
      }
    }
    return super.onCustomCommand(session, controller, customCommand, args)
  }

  @OptIn(UnstableApi::class)
  override fun onGetLibraryRoot(
    session: MediaLibraryService.MediaLibrarySession,
    browser: MediaSession.ControllerInfo,
    params: LibraryParams?
  ): ListenableFuture<LibraryResult<MediaItem>> {
    val own = browser.uid == applicationInfo.uid || browser.packageName == packageName
    val auto = session.isAutoCompanionController(browser)
    val automotive = session.isAutomotiveController(browser)
    val car = auto || automotive
    val recent = params?.isRecent == true
    val eligible = !own && (car || browser.isTrusted) && (!recent || car)
    val root = browseRootItem()
    Log.d(
      "TrackPlayer",
      "[RNTP-ROOT] runId=${NativePlaybackDiagnostics.runId(this) ?: "-"} " +
        "package=${browser.packageName} uid=${browser.uid} " +
        "own=${own} trusted=${browser.isTrusted} " +
        "auto=${auto} automotive=${automotive} " +
        "recent=${recent} eligible=${eligible}",
    )
    // Media3 reuses legacy root controllers across connections without disconnect callbacks.
    val isLegacy = browser.controllerVersion == MediaSession.ControllerInfo.LEGACY_CONTROLLER_VERSION
    if (eligible && (isLegacy || browseRefreshControllers.add(browser))) {
      ReactRuntimeBootCoordinator.requestLibraryRootRuntime(this)
      val source = when {
        auto -> "android-auto"
        automotive -> "android-automotive"
        else -> "other"
      }
      val now = browseRefreshClock()
      val lastRefresh = lastBrowseRefreshAtMs
      val suppressed = lastRefresh != null && now - lastRefresh < BROWSE_REFRESH_MIN_INTERVAL_MS
      if (!suppressed) lastBrowseRefreshAtMs = now
      val action = if (suppressed) "refresh-suppressed" else "refresh-requested"
      Log.d(
        "TrackPlayer",
        "[RNTP-BROWSE] $action runId=${NativePlaybackDiagnostics.runId(this) ?: "-"} " +
          "source=$source package=${browser.packageName}",
      )
      if (!suppressed) {
        EventBroker.submit(applicationContext, BrowseRefreshRequestedEvent(source))
      }
    }
    return Futures.immediateFuture(LibraryResult.ofItem(root, params))
  }

  override fun onPlayerCommandRequest(session: MediaSession, controller: MediaSession.ControllerInfo, playerCommand: Int): Int {
    if (ControllerOwner.from(controller.connectionHints) != null) {
      pendingPlayerCommands.add(controller)
    } else if (playerCommand == Player.COMMAND_PLAY_PAUSE || playerCommand == Player.COMMAND_PREPARE ||
      playerCommand == Player.COMMAND_SEEK_TO_DEFAULT_POSITION) {
      remotePlayerCommands.getOrPut(controller) { ArrayDeque() }.addLast(playerCommand)
    }
    return SessionResult.RESULT_SUCCESS
  }

  override fun onPlayerInteractionFinished(session: MediaSession, controller: MediaSession.ControllerInfo, playerCommands: Player.Commands) {
    remotePlayerCommands.remove(controller)
    playPreparations.remove(controller)?.forEach { it() }
    pendingPlayerCommands.remove(controller)
    commandWaiters.remove(controller)?.set(SessionResult(SessionResult.RESULT_SUCCESS))
  }

  override fun onDisconnected(session: MediaSession, controller: MediaSession.ControllerInfo) {
    remotePlayerCommands.remove(controller)
    playPreparations.remove(controller)
    if (legacyOwner?.first === controller) {
      legacyOwner?.second?.let { it.remoteCommands?.cancel(it) }
      legacyOwner = null
      legacyPolicy = LegacyPolicy()
    }
    pendingPlayerCommands.remove(controller)
    commandWaiters.remove(controller)?.set(SessionResult(SessionError.ERROR_SESSION_DISCONNECTED))
    browseRefreshControllers.remove(controller)
    if (playbackStartControllers.remove(controller)
      && playbackStartControllers.isEmpty() && !playbackStartRequested) {
      cancelPlaybackStart()
    }
    super.onDisconnected(session, controller)
  }

  override fun onGetChildren(
    session: MediaLibraryService.MediaLibrarySession,
    browser: MediaSession.ControllerInfo,
    parentId: String,
    page: Int,
    pageSize: Int,
    params: LibraryParams?
  ): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> {
    val browseTree = BrowseTreeRepository.snapshot(this)

    if (parentId == BROWSE_ROOT_ID) {
      val categoryItems = browseTree.categories.map { it.toMediaItem() }
      return Futures.immediateFuture(LibraryResult.ofItemList(ImmutableList.copyOf(categoryItems), params))
    }

    // Check if it's a category
    val category = browseTree.findCategory(parentId)
    if (category != null) {
      val mediaItems = category.items.map { it.toMediaItem(this) }
      return Futures.immediateFuture(LibraryResult.ofItemList(ImmutableList.copyOf(mediaItems), params))
    }

    // Check if it's a browsable item with children
    val browseItem = browseTree.findItem(parentId)
    if (browseItem != null && browseItem.children != null) {
      val mediaItems = browseItem.children.map { it.toMediaItem(this) }
      return Futures.immediateFuture(LibraryResult.ofItemList(ImmutableList.copyOf(mediaItems), params))
    }

    return Futures.immediateFuture(LibraryResult.ofError(LibraryResult.RESULT_ERROR_BAD_VALUE))
  }

  override fun onGetItem(
    session: MediaLibraryService.MediaLibrarySession,
    browser: MediaSession.ControllerInfo,
    mediaId: String
  ): ListenableFuture<LibraryResult<MediaItem>> {
    if (mediaId == BROWSE_ROOT_ID) {
      return Futures.immediateFuture(LibraryResult.ofItem(browseRootItem(), null))
    }
    val currentTree = BrowseTreeRepository.snapshot(this)
    val browseTree = if (currentTree.findCategory(mediaId) != null || currentTree.findItem(mediaId) != null) {
      currentTree
    } else {
      BrowseTreeRepository.previousSnapshot() ?: currentTree
    }

    val category = browseTree.findCategory(mediaId)
    if (category != null) {
      return Futures.immediateFuture(LibraryResult.ofItem(category.toMediaItem(), null))
    }

    val browseItem = browseTree.findItem(mediaId)
    if (browseItem != null) {
      return Futures.immediateFuture(LibraryResult.ofItem(browseItem.toMediaItem(this), null))
    }

    return Futures.immediateFuture(LibraryResult.ofError(LibraryResult.RESULT_ERROR_BAD_VALUE))
  }

  @OptIn(UnstableApi::class)
  override fun onSetMediaItems(
    mediaSession: MediaSession,
    controller: MediaSession.ControllerInfo,
    mediaItems: MutableList<MediaItem>,
    startIndex: Int,
    startPositionMs: Long,
  ): ListenableFuture<MediaSession.MediaItemsWithStartPosition> {
    val browseTree = BrowseTreeRepository.snapshot(this)

    if (mediaItems.size == 1 && mediaItems[0].localConfiguration == null) {
      val mediaId = mediaItems[0].mediaId
      val playableSiblings = browseTree.findPlayableSiblings(mediaId)
        ?: if (browseTree.findItem(mediaId) == null && browseTree.findCategory(mediaId) == null) {
          BrowseTreeRepository.previousSnapshot()?.findPlayableSiblings(mediaId)
        } else null
      playableSiblings?.let { (siblings, index) ->
        val queue = siblings.map { it.toMediaItem(this) }
        return Futures.immediateFuture(
          MediaSession.MediaItemsWithStartPosition(queue, index, startPositionMs)
        )
      }
    }

    val resolved = mediaItems.map { resolveBrowseMediaItem(browseTree, it) }
    return Futures.immediateFuture(
      MediaSession.MediaItemsWithStartPosition(resolved, startIndex, startPositionMs)
    )
  }

  @OptIn(UnstableApi::class)
  override fun onAddMediaItems(
    mediaSession: MediaSession,
    controller: MediaSession.ControllerInfo,
    mediaItems: MutableList<MediaItem>
  ): ListenableFuture<MutableList<MediaItem>> {
    val browseTree = BrowseTreeRepository.snapshot(this)
    val resolved = mediaItems.map { resolveBrowseMediaItem(browseTree, it) }.toMutableList()
    return Futures.immediateFuture(resolved)
  }

  private fun resolveBrowseMediaItem(browseTree: BrowseTree, requested: MediaItem): MediaItem {
    if (requested.localConfiguration != null) return requested
    val browseItem = browseTree.findItem(requested.mediaId)
      ?: if (browseTree.findCategory(requested.mediaId) == null) {
        BrowseTreeRepository.previousSnapshot()?.findItem(requested.mediaId)
      } else null
    return browseItem?.toMediaItem(this) ?: requested
  }

  private fun browseRootItem(): MediaItem = MediaItem.Builder()
    .setMediaId(BROWSE_ROOT_ID)
    .setMediaMetadata(
      MediaMetadata.Builder()
        .setIsBrowsable(true)
        .setIsPlayable(false)
        .setMediaType(MediaMetadata.MEDIA_TYPE_FOLDER_MIXED)
        .build()
    )
    .build()

  // endregion

  // region Session Commands

  internal fun buildSessionCommands() =
    MediaSession.ConnectionResult.DEFAULT_SESSION_AND_LIBRARY_COMMANDS.buildUpon()
      .add(SessionCommand(COMMAND_UPDATE_COMMANDS, Bundle.EMPTY))
      .add(SessionCommand(COMMAND_AWAIT_PLAYER_COMMANDS, Bundle.EMPTY))
      .add(SessionCommand(COMMAND_PLAY, Bundle.EMPTY))
      .add(SessionCommand(COMMAND_SEEK_TO_LIVE_EDGE, Bundle.EMPTY))
      .add(SessionCommand(COMMAND_PAUSE, Bundle.EMPTY))
      .add(SessionCommand(COMMAND_STOP, Bundle.EMPTY))
      .add(SessionCommand(COMMAND_SEEK_TO, Bundle.EMPTY))
      .add(SessionCommand(COMMAND_SEEK_BY, Bundle.EMPTY))
      .add(SessionCommand(COMMAND_SEEK_TO_NEXT, Bundle.EMPTY))
      .add(SessionCommand(COMMAND_SEEK_TO_PREVIOUS, Bundle.EMPTY))
      .add(SessionCommand(COMMAND_UPDATE_PROGRESS_SYNC_HEADERS, Bundle.EMPTY))
      .add(SessionCommand(COMMAND_SLEEP_AFTER_TIME, Bundle.EMPTY))
      .add(SessionCommand(COMMAND_SLEEP_AFTER_MEDIA_ITEM, Bundle.EMPTY))
      .add(SessionCommand(COMMAND_CANCEL_SLEEP_TIMER, Bundle.EMPTY))
      .add(SessionCommand(COMMAND_PRELOAD, Bundle.EMPTY))
      .add(SessionCommand(COMMAND_CANCEL_PRELOAD, Bundle.EMPTY))
      .build()

  // endregion

  // region Player Commands

  private fun buildPlayerCommands(config: PlayerConfig): Player.Commands {
    val builder = MediaSession.ConnectionResult.DEFAULT_PLAYER_COMMANDS.buildUpon()

    builder.remove(Player.COMMAND_SEEK_TO_NEXT)
    builder.remove(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
    builder.remove(Player.COMMAND_SEEK_TO_PREVIOUS)
    builder.remove(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
    builder.remove(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)
    builder.remove(Player.COMMAND_PLAY_PAUSE)
    builder.remove(Player.COMMAND_STOP)
    builder.remove(Player.COMMAND_SEEK_FORWARD)
    builder.remove(Player.COMMAND_SEEK_BACK)

    config.availableCommands.forEach {
      when (it) {
        PlayerCommand.SEEK -> builder.add(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)
        PlayerCommand.PLAY_PAUSE -> builder.add(Player.COMMAND_PLAY_PAUSE)
        PlayerCommand.NEXT -> {
          builder.add(Player.COMMAND_SEEK_TO_NEXT)
          builder.add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
        }
        PlayerCommand.PREVIOUS -> {
          builder.add(Player.COMMAND_SEEK_TO_PREVIOUS)
          builder.add(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
        }
        PlayerCommand.STOP -> builder.add(Player.COMMAND_STOP)
        PlayerCommand.SKIP_FORWARD -> builder.add(Player.COMMAND_SEEK_FORWARD)
        PlayerCommand.SKIP_BACKWARD -> builder.add(Player.COMMAND_SEEK_BACK)
      }
    }

    return builder.build()
  }

  private fun mediaButtonPreferencesFor(config: PlayerConfig): List<CommandButton> =
    buildMediaButtonPreferences(
      config.availableCommands,
      config.seekBackIncrementMs,
      config.seekForwardIncrementMs,
    ) { mediaButtonLabels(this) }

  @OptIn(UnstableApi::class)
  private fun syncMediaButtonPreferences(session: MediaSession, config: PlayerConfig) {
    val preferences = mediaButtonPreferencesFor(config)
    // Setting even an unchanged empty list rewrites the platform slot-reservation extras.
    if (preferences != session.mediaButtonPreferences) {
      session.setMediaButtonPreferences(preferences)
    }
  }

  @OptIn(UnstableApi::class)
  private fun logRemoteCommands(source: String, config: PlayerConfig, session: MediaSession) {
    Log.d(
      "TrackPlayer",
      "[RNTP-COMMANDS] runId=${NativePlaybackDiagnostics.runId(this) ?: "-"} source=$source " +
        "capabilities=${config.availableCommands.joinToString(",") { it.value }} " +
        "buttons=${session.mediaButtonPreferences.joinToString(",") { it.playerCommand.toString() }} " +
        "controllers=${session.connectedControllers.size} ${remoteHandlingLogFields(config, legacyPolicy)}",
    )
  }

  // endregion

  // region Remote Control Handling

  internal fun currentPlaybackRoute(): PlaybackRoute =
    if (castPlayer?.isCastSessionAvailable() == true) PlaybackRoute.REMOTE_CAST
    else PlaybackRoute.LOCAL

  internal fun handlePlay(player: Player) {
    requestPlaybackStart()
    if (player.playbackState == Player.STATE_IDLE && player.mediaItemCount > 0) {
      player.prepare()
    }
    LiveEdgeController.play(
      player,
      playerConfig?.liveResumeBehavior ?: LiveResumeBehavior.POSITION,
      currentPlaybackRoute(),
    )
    if (playerConfig?.liveResumeBehavior == LiveResumeBehavior.LIVE_EDGE) {
      livePositionGuard.onSeek(player)
    }
  }

  internal fun handleStop(player: Player) {
    cancelPlaybackStart()
    // Media3 stop() retains position; the documented contract resets it, matching iOS.
    player.stop()
    player.seekToDefaultPosition()
    livePositionGuard.onSeek(player)
  }

  internal var reactContextUsable: () -> Boolean = {
    legacyOwner?.second?.isUsable(applicationContext) == true
  }

  private fun advanceOutputEpoch() {
    outputEpoch++
    legacyOwner?.second?.let { it.remoteCommands?.bind(it, this, outputEpoch) }
  }

  private fun consumeRemotePlayerCommand(command: Int): Boolean {
    val requests = remotePlayerCommands[mediaSession?.controllerForCurrentRequest] ?: return false
    if (requests.firstOrNull() != command) return false
    requests.removeFirst()
    return true
  }

  private fun deferPlayPreparation(command: Int, action: () -> Unit): Boolean {
    if (consumeRemotePlayerCommand(command)) return false
    val requester = mediaSession?.controllerForCurrentRequest
    if (requester != null && ControllerOwner.from(requester.connectionHints) != null) return false
    val owner = legacyOwner?.second ?: return false
    if (owner.remoteCommands?.handles("play") != true) return false
    val preparations = playPreparations.getOrPut(requester) { mutableListOf() }
    // Media3 prepares/seeks before play(); explicit prepare requests have their own command entry.
    preparations.add(owner.remoteCommands.guardDefault(action))
    remoteCommandHandler.post {
      if (playPreparations[requester] === preparations) {
        playPreparations.remove(requester)
        preparations.forEach { it() }
      }
    }
    return true
  }

  private fun handleRemoteCommand(command: PlayerCommand, event: EmitEvent, allowLegacy: Boolean = true, nativeAction: () -> Unit) {
    val key = when (event.type) {
      EmitEventType.REMOTE_PLAY -> "play"
      EmitEventType.REMOTE_PAUSE -> "pause"
      EmitEventType.REMOTE_SKIP_FORWARD -> "skipForward"
      EmitEventType.REMOTE_SKIP_BACKWARD -> "skipBackward"
      else -> command.value
    }
    if (legacyOwner?.second?.remoteCommands?.route(key, event, nativeAction) == true) return
    val handling = if (allowLegacy) legacyPolicy.handlingFor(command) else RemoteControlHandling.NATIVE
    if (handling == RemoteControlHandling.JS && reactContextUsable()) {
      emitEvent(event)
    } else {
      nativeAction()
      if (handling == RemoteControlHandling.JS) {
        EventBroker.recordColdRemoteFallback(applicationContext, event)
      }
    }
  }

  // Media3 caches increments per session and refreshes them only through these callbacks.
  @OptIn(UnstableApi::class)
  private fun announceSeekIncrementChanges(previous: PlayerConfig, current: PlayerConfig) {
    val backMs = current.seekBackIncrementMs
    val forwardMs = current.seekForwardIncrementMs
    val backChanged = backMs != previous.seekBackIncrementMs
    val forwardChanged = forwardMs != previous.seekForwardIncrementMs
    val player = mediaSession?.player
    if (player == null || (!backChanged && !forwardChanged)) return
    val events = Player.Events(
      FlagSet.Builder()
        .addIf(Player.EVENT_SEEK_BACK_INCREMENT_CHANGED, backChanged)
        .addIf(Player.EVENT_SEEK_FORWARD_INCREMENT_CHANGED, forwardChanged)
        .build()
    )
    for (listener in sessionPlayerListeners.toList()) {
      if (backChanged) listener.onSeekBackIncrementChanged(backMs)
      if (forwardChanged) listener.onSeekForwardIncrementChanged(forwardMs)
      listener.onEvents(player, events)
    }
  }

  // endregion

  // region Sleep Timer

  private fun startSleepCountdownTimer() {
    sleepTimer?.cancel()
    val handler = Handler(Looper.getMainLooper())
    sleepTimer = java.util.Timer().apply {
      scheduleAtFixedRate(object : java.util.TimerTask() {
        override fun run() {
          handler.post { sleepTimerController?.tick() }
        }
      }, 1000L, 1000L)
    }
  }

  private fun persistSleepTimerState() {
    val prefs = getSharedPreferences(TrackPlayerModule.PLAYER_PREFS_NAME, MODE_PRIVATE)
    val editor = prefs.edit()
    val state = sleepTimerController?.getState()
    if (state == null) {
      editor.remove(SLEEP_TIMER_STATE_KEY)
    } else {
      val type = state["type"] as String
      val json = JSONObject().apply {
        put("type", type)
        if (type == "time") {
          put("remainingSeconds", state["remainingSeconds"] as Double)
          put("fadeOutSeconds", state["fadeOutSeconds"] as Double)
        } else {
          put("index", state["index"] as Int)
        }
      }
      editor.putString(SLEEP_TIMER_STATE_KEY, json.toString())
    }
    editor.apply()
  }

  // endregion

  // region Preloading

  @OptIn(UnstableApi::class)
  private fun preloadUri(uri: String) {
    val cache = simpleCache ?: return

    val preloadUpstreamFactory = DefaultDataSource.Factory(this, DefaultHttpDataSource.Factory())
    val cacheDataSourceFactory = CacheDataSource.Factory()
      .setCache(cache)
      .setUpstreamDataSourceFactory(preloadUpstreamFactory)

    // Build the task before registering it so the map can never observe the job
    // finish before its entry exists, and so the finally-block can remove only
    // its OWN entry (a concurrent cancel + re-preload may have replaced it).
    // `self[0]` is published-before the task runs by the execute() below.
    val self = arrayOfNulls<java.util.concurrent.Future<*>>(1)
    val task = java.util.concurrent.FutureTask<Unit>(java.util.concurrent.Callable {
      try {
        if (isHlsUri(uri)) {
          // HLS: parse the playlist and warm every media segment (plus key and
          // init map) into the same SimpleCache the player reads from. Default
          // cache keys are used on both paths, so segments warmed here are hit
          // on playback. Whole-stream download is intentional: COMMAND_PRELOAD
          // carries no duration window (if one is ever added, swap this for a
          // segment-prefix downloader to match iOS's Preloader).
          HlsDownloader(MediaItem.fromUri(uri), cacheDataSourceFactory)
            .download(/* progressListener= */ null)
        } else {
          // Progressive media: a single CacheWriter pass caches the whole file.
          CacheWriter(
            cacheDataSourceFactory.createDataSource(),
            DataSpec(Uri.parse(uri)),
            /* temporaryBuffer= */ null,
            /* progressListener= */ null
          ).cache()
        }
      } catch (e: Exception) {
        // Cancelled or failed — silently ignore. On cancel the cache holds a
        // partial-but-safe span (media3 never serves an incomplete segment as
        // complete), so a later play simply re-fetches the unfinished tail.
      } finally {
        activePreloads.remove(uri, self[0])
      }
      Unit
    })
    self[0] = task

    // Atomic dedup gate: only the winner of putIfAbsent runs; a duplicate
    // in-flight preload of the same URI is dropped.
    if (activePreloads.putIfAbsent(uri, task) != null) return
    try {
      preloadExecutor.execute(task)
    } catch (e: java.util.concurrent.RejectedExecutionException) {
      // Executor already shut down (service tearing down): unregister so the map
      // doesn't retain a task that will never run.
      activePreloads.remove(uri, task)
    }
  }

  private fun cancelPreloadUri(uri: String) {
    activePreloads.remove(uri)?.cancel(true)
  }

  // endregion

  // region Progress Sync

  private fun startProgressSyncTimer() {
    val interval = playerConfig?.progressSyncIntervalSeconds ?: 0.0
    if (interval <= 0) return

    stopProgressSyncTimer(fireFinalTick = false)

    val handler = Handler(Looper.getMainLooper())
    val intervalMs = (interval * 1000).toLong()

    progressSyncTimer = java.util.Timer().apply {
      scheduleAtFixedRate(object : java.util.TimerTask() {
        override fun run() {
          handler.post { onProgressSyncTick() }
        }
      }, intervalMs, intervalMs)
    }
  }

  private fun stopProgressSyncTimer(fireFinalTick: Boolean) {
    if (fireFinalTick && progressSyncTimer != null) {
      onProgressSyncTick()
    }
    progressSyncTimer?.cancel()
    progressSyncTimer = null
  }

  private fun onProgressSyncTick() {
    val player = activePlayer ?: return
    val mediaItem = player.currentMediaItem ?: return
    val mediaId = mediaItem.mediaId
    val position = livePositionGuard.reportedPositionMs(player) / 1000.0
    val duration = player.duration / 1000.0
    val timestamp = System.currentTimeMillis()

    val json = JSONObject().apply {
      put("mediaId", mediaId)
      put("position", position)
      put("duration", duration)
      put("timestamp", timestamp)
    }

    // Emit event
    this@TrackPlayerPlaybackService.emitEvent(
      PlaybackProgressUpdatedEvent(
        mediaId = mediaId,
        position = position,
        duration = duration,
        timestamp = timestamp
      )
    )

    // HTTP POST
    val config = playerConfig ?: return
    val url = config.progressSyncHttpUrl ?: return
    if (progressSyncExecutor == null) {
      progressSyncExecutor = java.util.concurrent.Executors.newSingleThreadExecutor()
    }
    val headers = config.progressSyncHttpHeaders
    val body = json.toString()
    progressSyncExecutor?.execute {
      try {
        val connection = java.net.URL(url).openConnection() as java.net.HttpURLConnection
        connection.requestMethod = "POST"
        connection.connectTimeout = 10000
        connection.readTimeout = 10000
        connection.setRequestProperty("Content-Type", "application/json")
        headers?.forEach { (key, value) -> connection.setRequestProperty(key, value) }
        connection.doOutput = true
        connection.outputStream.use { it.write(body.toByteArray()) }
        connection.responseCode // trigger the request
        connection.disconnect()
      } catch (_: Exception) {
        // fire-and-forget
      }
    }
  }

  // endregion

  companion object {
    internal var mediaButtonLabels: (Context) -> MediaButtonLabels = MediaButtonLabels::from

    internal fun resetMediaButtonLabelsForTesting() {
      mediaButtonLabels = MediaButtonLabels::from
    }

    private const val ACTION_START_PLAYBACK = "com.doublesymmetry.trackplayer.START_PLAYBACK"
    internal const val BROWSE_REFRESH_MIN_INTERVAL_MS = 15_000L
    internal var browseRefreshClock: () -> Long = SystemClock::elapsedRealtime
    private var lastBrowseRefreshAtMs: Long? = null

    internal fun resetBrowseRefreshForTesting() {
      browseRefreshClock = SystemClock::elapsedRealtime
      lastBrowseRefreshAtMs = null
    }

    const val BROWSE_ROOT_ID = "trackplayer_root"
    const val COMMAND_AWAIT_PLAYER_COMMANDS = "com.doublesymmetry.trackplayer.AWAIT_PLAYER_COMMANDS"
    const val COMMAND_UPDATE_COMMANDS = "trackplayer.update_commands"
    const val COMMAND_PLAY = "trackplayer.play"
    const val COMMAND_SEEK_TO_LIVE_EDGE = "trackplayer.seek_to_live_edge"
    const val COMMAND_PAUSE = "trackplayer.pause"
    const val COMMAND_STOP = "trackplayer.stop"
    const val COMMAND_SEEK_TO = "trackplayer.seek_to"
    const val COMMAND_SEEK_BY = "trackplayer.seek_by"
    const val COMMAND_SEEK_TO_NEXT = "trackplayer.seek_to_next"
    const val COMMAND_SEEK_TO_PREVIOUS = "trackplayer.seek_to_previous"
    const val COMMAND_UPDATE_PROGRESS_SYNC_HEADERS = "trackplayer.update_progress_sync_headers"
    const val COMMAND_SLEEP_AFTER_TIME = "trackplayer.sleep_after_time"
    const val COMMAND_SLEEP_AFTER_MEDIA_ITEM = "trackplayer.sleep_after_media_item"
    const val COMMAND_CANCEL_SLEEP_TIMER = "trackplayer.cancel_sleep_timer"
    const val SLEEP_TIMER_STATE_KEY = "sleep_timer_state"
    const val COMMAND_PRELOAD = "trackplayer.preload"
    const val COMMAND_CANCEL_PRELOAD = "trackplayer.cancel_preload"
    private const val CACHE_DIRECTORY_NAME = "trackplayer_cache"
    private val cacheLifecycleLock = Any()

    @Volatile
    var sharedCache: SimpleCache? = null
      private set

    /** Removes all entries from the active cache or its on-disk directory. */
    fun clearCache(context: android.content.Context) {
      synchronized(cacheLifecycleLock) {
        val cache = sharedCache
        if (cache != null) {
          cache.keys.toList().forEach { key -> cache.removeResource(key) }
        } else {
          File(context.cacheDir, CACHE_DIRECTORY_NAME)
            .listFiles()
            ?.forEach { it.deleteRecursively() }
        }
      }
    }
  }
}
