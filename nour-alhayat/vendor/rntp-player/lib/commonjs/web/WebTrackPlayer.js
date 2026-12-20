"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.WebTrackPlayer = void 0;
var _index = require("../events/index.js");
var _RepeatMode = require("../interfaces/RepeatMode.js");
var _EventBus = require("./EventBus.js");
var _MediaSessionController = require("./MediaSessionController.js");
var _QueueManager = require("./QueueManager.js");
var _RemoteCommandRouter = require("./RemoteCommandRouter.js");
var _SleepTimerController = require("./SleepTimerController.js");
var _env = require("./env.js");
var _AudioEngine = require("./engines/AudioEngine.js");
var _resolveEngine = require("./engines/resolveEngine.js");
/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

/**
 * Pure-TS implementation of the native module Spec for the web platform.
 * Receives already-resolved payloads from src/audio.ts.
 */
class WebTrackPlayer {
  eventBus = new _EventBus.EventBus();
  queue = new _QueueManager.QueueManager();
  provider = null;
  injectedProvider = null;
  engine = null;
  engineGeneration = 0;
  isSetup = false;
  playWhenReady = false;
  liveResumeBehavior = 'position';
  engineState = 'idle';
  repeatMode = _RepeatMode.RepeatMode.Off;
  volume = 1;
  speed = 1;
  lastEmittedState = _index.PlaybackState.Idle;
  lastEmittedPlaying = false;
  warned = new Set();
  lastProgressEmitMs = 0;
  firstPlayingSeen = false;
  remoteCommands = new _RemoteCommandRouter.RemoteCommandRouter(request => this.eventBus.emit('event.remote-command', request));
  sleepTimer = new _SleepTimerController.SleepTimerController({
    pause: () => this.pause(),
    getVolume: () => this.volume,
    setEngineVolume: v => this.engine?.setVolume(v),
    onTriggered: type => this.eventBus.emit(_index.Event.SleepTimerTriggered, {
      type
    })
  });
  constructor(options = {}) {
    this.injectedProvider = options.engineProvider ?? null;
    this.mediaSession = new _MediaSessionController.MediaSessionController({
      play: () => this.play(),
      pause: () => this.pause(),
      stop: () => this.stop(),
      next: () => this.skipToNext(),
      previous: () => this.skipToPrevious(),
      seekTo: position => this.seekTo(position),
      seekBy: offset => this.seekBy(offset),
      remoteCommand: (command, payload, action) => this.remoteCommands.route(command, payload, action),
      emit: (event, payload) => this.eventBus.emit(event, payload)
    }, options.mediaSession);
  }

  // ── Setup / teardown ────────────────────────────────

  setupPlayer(config) {
    if (this.injectedProvider == null && typeof window === 'undefined') {
      throw new Error('@nour/rntp-player: setupPlayer() was called outside a browser (server-side ' + 'rendering?). Call it on the client, e.g. inside a useEffect.');
    }
    if (this.isSetup) this.destroy();
    const generation = this.engineGeneration;
    this.engineCallbacks = {
      onStateChange: state => {
        if (generation === this.engineGeneration) this.handleEngineState(state);
      },
      onEnded: () => {
        if (generation === this.engineGeneration) this.handleEnded();
      },
      onError: error => {
        if (generation === this.engineGeneration) this.handleEngineError(error);
      },
      onTimeUpdate: position => {
        if (generation === this.engineGeneration) this.handleTimeUpdate(position);
      }
    };
    this.provider = this.injectedProvider ?? new _resolveEngine.DefaultEngineProvider();
    this.liveResumeBehavior = config.liveResumeBehavior === 'live-edge' ? 'live-edge' : 'position';
    this.isSetup = true;
    this.remoteCommands.setActive(true);
    this.mediaSession.setup();
  }
  destroy() {
    this.engineGeneration++;
    this.isSetup = false;
    this.remoteCommands.setActive(false);
    this.sleepTimer.destroy();
    this.mediaSession.destroy();
    this.firstPlayingSeen = false;
    this.provider?.destroy();
    this.provider = null;
    this.engine = null;
    this.queue.clear();
    this.playWhenReady = false;
    this.liveResumeBehavior = 'position';
    this.engineState = 'idle';
    this.lastEmittedState = _index.PlaybackState.Idle;
    this.lastEmittedPlaying = false;
  }

  // ── Playback ────────────────────────────────────────

  play() {
    this.requireSetup('play');
    this.playWhenReady = true;
    if (this.engine == null && this.queue.current != null) {
      this.loadCurrent({
        autoplay: true
      });
    } else if (this.liveResumeBehavior === 'live-edge' && this.queue.current?.isLive === true) {
      this.engine?.seekToLiveEdge(true);
    } else {
      this.engine?.play();
    }
    this.emitDerivedState();
  }
  pause() {
    this.requireSetup('pause');
    this.playWhenReady = false;
    this.engine?.pause();
    this.emitDerivedState();
  }
  seekToLiveEdge() {
    this.requireSetup('seekToLiveEdge');
    if (this.queue.current?.isLive !== true) return;
    this.engine?.seekToLiveEdge(this.playWhenReady);
  }
  stop() {
    this.requireSetup('stop');
    this.playWhenReady = false;
    this.engine?.stop();
    this.emitDerivedState();
  }
  seekTo(position) {
    this.requireSetup('seekTo');
    this.engine?.seekTo(Math.max(0, position));
  }
  seekBy(offset) {
    this.requireSetup('seekBy');
    const {
      position
    } = this.getProgress();
    this.seekTo(position + offset);
  }
  skipToNext() {
    this.requireSetup('skipToNext');
    if (this.queue.next(this.repeatMode === _RepeatMode.RepeatMode.All)) {
      this.loadCurrent({
        autoplay: this.playWhenReady
      });
      this.emitTransition('seek');
    }
  }
  skipToPrevious() {
    this.requireSetup('skipToPrevious');
    if (this.getProgress().position > 3) {
      this.seekTo(0);
      return;
    }
    if (this.queue.previous(this.repeatMode === _RepeatMode.RepeatMode.All)) {
      this.loadCurrent({
        autoplay: this.playWhenReady
      });
      this.emitTransition('seek');
    }
  }
  skipToIndex(index) {
    this.requireSetup('skipToIndex');
    this.queue.jump(index);
    this.loadCurrent({
      autoplay: this.playWhenReady
    });
    this.emitTransition('seek');
  }
  retry() {
    this.requireSetup('retry');
    if (this.lastEmittedState !== _index.PlaybackState.Error) return;
    const position = this.getProgress().position;
    this.loadCurrent({
      autoplay: false,
      position
    });
  }
  setPlaybackSpeed(speed) {
    this.requireSetup('setPlaybackSpeed');
    this.speed = speed;
    this.engine?.setPlaybackSpeed(speed);
  }
  setPlaybackPitch(_pitch) {
    // The web engine already preserves pitch while changing speed; independent
    // pitch shifting is intentionally left to the native Media3 processor.
  }
  setVolume(volume) {
    this.requireSetup('setVolume');
    this.volume = Math.min(1, Math.max(0, volume));
    this.engine?.setVolume(this.volume);
  }

  // ── Queue ───────────────────────────────────────────

  setMediaItem(mediaItem) {
    this.setMediaItems([mediaItem], 0);
  }
  setMediaItems(mediaItems, startIndex) {
    this.requireSetup('setMediaItems');
    this.queue.clear();
    this.queue.add(mediaItems);
    this.playWhenReady = false;
    if (mediaItems.length > 0) {
      this.queue.jump(Math.min(startIndex, mediaItems.length - 1));
      this.loadCurrent({
        autoplay: false
      });
    }
    this.emitQueueChanged();
    this.emitTransition('playlistChanged');
  }
  addMediaItem(mediaItem) {
    this.addMediaItems([mediaItem]);
  }
  addMediaItems(mediaItems) {
    this.requireSetup('addMediaItems');
    const wasEmpty = this.queue.items.length === 0;
    this.queue.add(mediaItems);
    this.emitQueueChanged();
    if (wasEmpty && this.queue.items.length > 0) {
      this.queue.jump(0);
      this.loadCurrent({
        autoplay: false
      });
      this.emitTransition('playlistChanged');
    }
  }
  insertMediaItem(index, mediaItem) {
    this.insertMediaItems(index, [mediaItem]);
  }
  insertMediaItems(index, mediaItems) {
    this.requireSetup('insertMediaItems');
    this.queue.insert(index, mediaItems);
    this.emitQueueChanged();
  }
  removeMediaItem(index) {
    this.requireSetup('removeMediaItem');
    const removedCurrent = this.queue.remove(index);
    this.emitQueueChanged();
    if (removedCurrent) this.afterCurrentRemoved();
  }
  removeMediaItems(fromIndex, toIndex) {
    this.requireSetup('removeMediaItems');
    const removedCurrent = this.queue.removeRange(fromIndex, toIndex);
    this.emitQueueChanged();
    if (removedCurrent) this.afterCurrentRemoved();
  }
  clear() {
    this.requireSetup('clear');
    this.queue.clear();
    this.engine?.stop();
    this.playWhenReady = false;
    this.emitQueueChanged();
    this.emitTransition('playlistChanged');
    this.emitDerivedState();
  }
  replaceMediaItem(index, mediaItem) {
    this.requireSetup('replaceMediaItem');
    const isActive = index === this.queue.currentIndex;
    const sameUrl = isActive && this.queue.current != null && (0, _AudioEngine.uriOf)(this.queue.current.url) === (0, _AudioEngine.uriOf)(mediaItem.url);
    this.queue.replace(index, mediaItem);
    this.emitQueueChanged();
    if (isActive && !sameUrl) {
      this.loadCurrent({
        autoplay: this.playWhenReady
      });
      this.emitTransition('playlistChanged');
    } else if (isActive) {
      this.emitMetadataChanged();
    }
  }
  moveMediaItem(fromIndex, toIndex) {
    this.requireSetup('moveMediaItem');
    this.queue.move(fromIndex, toIndex);
    this.emitQueueChanged();
  }
  updateMetadata(index, metadata) {
    this.requireSetup('updateMetadata');
    const existing = this.queue.items[index];
    if (existing == null) throw new Error(`updateMetadata index ${index} out of bounds`);
    this.queue.replace(index, {
      ...existing,
      ...metadata
    });
    if (index === this.queue.currentIndex) this.emitMetadataChanged();
  }

  // ── Getters ─────────────────────────────────────────

  getPlaybackState() {
    return this.mapState();
  }
  isPlaying() {
    return this.playWhenReady && this.mapState() === _index.PlaybackState.Ready;
  }
  getProgress() {
    const p = this.engine?.getProgress() ?? {
      position: 0,
      duration: 0,
      buffered: 0
    };
    return {
      ...p,
      cached: 0
    };
  }
  getPlaybackSpeed() {
    return this.speed;
  }
  getVolume() {
    return this.volume;
  }
  getActiveMediaItem() {
    return this.queue.current;
  }
  getActiveMediaItemIndex() {
    return this.queue.currentIndex >= 0 ? this.queue.currentIndex : null;
  }
  getQueue() {
    return [...this.queue.items];
  }
  getRepeatMode() {
    return this.repeatMode;
  }
  setRepeatMode(mode) {
    this.requireSetup('setRepeatMode');
    this.repeatMode = mode;
  }
  isShuffleEnabled() {
    return this.queue.isShuffleEnabled();
  }
  setShuffleEnabled(enabled) {
    this.requireSetup('setShuffleEnabled');
    this.queue.setShuffleEnabled(enabled);
  }

  // ── Web no-ops (documented in the parity matrix) ────

  setCommands(commands) {
    this.requireSetup('setCommands');
    this.mediaSession.setCommands(commands);
  }
  setRemoteHandlers(registration, commands) {
    this.remoteCommands.setRegistration(registration, commands);
  }
  acceptRemoteCommand(id, registration, accept) {
    return this.remoteCommands.accept(id, registration, accept);
  }
  performRemoteDefault(id) {
    this.remoteCommands.performDefault(id);
  }
  consumeRemoteCommand(id) {
    this.remoteCommands.consume(id);
  }
  completeHeadlessTask(_token) {}
  setBrowseTree(_categories) {
    this.warnOnce('setBrowseTree', 'setBrowseTree is Android Auto / CarPlay only.');
  }
  getBrowseTreeInfo() {
    this.warnOnce('getBrowseTreeInfo', 'getBrowseTreeInfo is Android Auto / CarPlay only.');
    return {
      isEmpty: true,
      revision: 0
    };
  }
  updateProgressSyncHeaders(_headers) {
    this.warnOnce('updateProgressSyncHeaders', 'progressSync is not yet supported on web.');
  }
  preload(item, _duration) {
    this.engineForItem(item)?.preload(item);
  }
  cancelPreload(item) {
    this.engineForItem(item)?.cancelPreload(item);
  }
  clearCache() {
    this.engine?.clearCache();
  }

  // ── Sleep timer ─────────────────────────────────────

  sleepAfterTime(seconds, fadeOutSeconds) {
    this.requireSetup('sleepAfterTime');
    this.sleepTimer.sleepAfterTime(seconds, fadeOutSeconds);
  }
  sleepAfterMediaItemAtIndex(index) {
    this.requireSetup('sleepAfterMediaItemAtIndex');
    this.sleepTimer.sleepAfterMediaItemAtIndex(index);
  }
  getSleepTimer() {
    return this.sleepTimer.getState();
  }
  cancelSleepTimer() {
    this.sleepTimer.cancel();
  }

  // ── RCTEventEmitter compat (no-ops on web) ──────────

  addListener(_eventType) {}
  removeListeners(_count) {}

  // ── Internals ───────────────────────────────────────

  requireSetup(method) {
    if (!this.isSetup) {
      throw new Error(`@nour/rntp-player: ${method}() called before setupPlayer().`);
    }
  }
  loadCurrent(opts) {
    this.lastProgressEmitMs = 0;
    const item = this.queue.current;
    if (item == null || this.provider == null) return;
    const next = this.provider.engineFor(item, this.engineCallbacks);
    if (this.engine && this.engine !== next) this.engine.stop();
    this.engine = next;
    this.engine.load(item, opts);
    this.engine.setVolume(this.volume);
    this.engine.setPlaybackSpeed(this.speed);
  }
  engineForItem(item) {
    return this.provider?.engineFor(item, this.engineCallbacks) ?? null;
  }
  afterCurrentRemoved() {
    if (this.queue.current != null) {
      this.loadCurrent({
        autoplay: this.playWhenReady
      });
    } else {
      this.engine?.stop();
      this.playWhenReady = false;
      this.emitDerivedState();
    }
    this.emitTransition('playlistChanged');
  }
  handleEngineState(state) {
    this.engineState = state;
    this.emitDerivedState();
  }
  handleEnded() {
    // Runs before any advance/replay so a sleep timer can pause on the right
    // boundary; if it fired, it cleared playWhenReady and we must not replay.
    this.sleepTimer.notifyItemEnded(this.queue.currentIndex);
    if (this.repeatMode === _RepeatMode.RepeatMode.One) {
      this.engine?.seekTo(0);
      if (this.playWhenReady) this.engine?.play();
      this.emitTransition('repeat');
      this.emitDerivedState();
      return;
    }
    if (this.queue.next(this.repeatMode === _RepeatMode.RepeatMode.All)) {
      this.loadCurrent({
        autoplay: this.playWhenReady
      });
      this.emitTransition('auto');
      return;
    }
    this.engineState = 'ended';
    this.playWhenReady = false;
    this.emitDerivedState();
  }
  handleEngineError(error) {
    if (error.code === 'play-not-permitted') {
      this.playWhenReady = false;
      this.eventBus.emit(_index.Event.PlaybackError, error);
      this.emitDerivedState();
      return;
    }
    this.engineState = 'error';
    this.eventBus.emit(_index.Event.PlaybackError, error);
    this.emitDerivedState();
  }
  handleTimeUpdate(position) {
    const nowMs = Date.now();
    if (nowMs - this.lastProgressEmitMs < 1000) return;
    this.lastProgressEmitMs = nowMs;
    const current = this.queue.current;
    if (current == null) return;
    const {
      duration
    } = this.getProgress();
    this.eventBus.emit(_index.Event.PlaybackProgressUpdated, {
      mediaId: current.mediaId ?? (0, _AudioEngine.uriOf)(current.url),
      position,
      duration,
      timestamp: nowMs
    });
    this.mediaSession.updatePositionState({
      duration,
      position,
      playbackRate: this.speed
    });
  }
  mapState() {
    switch (this.engineState) {
      case 'idle':
        return _index.PlaybackState.Idle;
      case 'loading':
      case 'buffering':
        return _index.PlaybackState.Buffering;
      case 'ready':
        return _index.PlaybackState.Ready;
      case 'ended':
        return _index.PlaybackState.Ended;
      case 'error':
        return _index.PlaybackState.Error;
    }
  }
  emitDerivedState() {
    const state = this.mapState();
    if (state !== this.lastEmittedState) {
      this.lastEmittedState = state;
      this.eventBus.emit(_index.Event.PlaybackStateChanged, {
        state
      });
    }
    const playing = this.isPlaying();
    if (playing !== this.lastEmittedPlaying) {
      this.lastEmittedPlaying = playing;
      this.eventBus.emit(_index.Event.IsPlayingChanged, {
        playing
      });
    }
    this.mediaSession.updatePlaybackState(playing ? 'playing' : this.queue.current != null ? 'paused' : 'none');
    if (playing && !this.firstPlayingSeen) {
      this.firstPlayingSeen = true;
      this.mediaSession.reassert();
    }
  }
  emitQueueChanged() {
    this.eventBus.emit(_index.Event.QueueChanged, undefined);
  }
  emitTransition(reason) {
    this.eventBus.emit(_index.Event.MediaItemTransition, {
      item: this.queue.current,
      index: this.queue.currentIndex >= 0 ? this.queue.currentIndex : -1,
      reason
    });
    this.mediaSession.updateMetadata(this.queue.current);
  }
  emitMetadataChanged() {
    const item = this.queue.current;
    if (item == null) return;
    this.eventBus.emit(_index.Event.MediaMetadataChanged, {
      title: item.title,
      artist: item.artist,
      albumTitle: item.albumTitle,
      artworkUrl: item.artworkUrl != null ? (0, _AudioEngine.uriOf)(item.artworkUrl) : undefined
    });
    this.mediaSession.updateMetadata(item);
  }
  warnOnce(key, message) {
    if (!_env.IS_DEV || this.warned.has(key)) return;
    this.warned.add(key);
    console.warn(`@nour/rntp-player (web): ${message}`);
  }
}
exports.WebTrackPlayer = WebTrackPlayer;
//# sourceMappingURL=WebTrackPlayer.js.map