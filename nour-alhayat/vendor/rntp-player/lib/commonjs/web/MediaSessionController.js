"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.MediaSessionController = void 0;
var _index = require("../events/index.js");
var _PlayerCommand = require("../interfaces/PlayerCommand.js");
var _AudioEngine = require("./engines/AudioEngine.js");
/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

const ALL_ACTIONS = ['play', 'pause', 'stop', 'seekto', 'seekforward', 'seekbackward', 'previoustrack', 'nexttrack'];
function defaultSession() {
  return typeof navigator !== 'undefined' && 'mediaSession' in navigator ? navigator.mediaSession : null;
}

/**
 * Bridges setCommands/metadata onto the browser MediaSession API: media keys,
 * lock-screen and notification controls, now-playing widgets. Feature-detected;
 * a silent no-op where the API is missing.
 */
class MediaSessionController {
  lastCommands = null;
  lastItem = null;
  active = true;
  epoch = 0;
  constructor(actions, session = defaultSession()) {
    this.actions = actions;
    this.session = session;
  }
  setup() {
    this.active = true;
    this.epoch++;
    this.reassert();
  }
  setCommands(config) {
    this.lastCommands = config;
    if (!this.active || this.session == null) return;
    const epoch = this.epoch;
    for (const action of ALL_ACTIONS) this.setHandler(action, null);
    const effective = cmd => {
      if (config.handling === 'js') return 'js';
      if (config.handling === 'hybrid') {
        return config.perCommandHandling?.[cmd] ?? 'native';
      }
      return 'native';
    };
    const dispatch = (cmd, key, native, event, payload = () => ({})) => {
      if (epoch !== this.epoch) return;
      if (this.actions.remoteCommand?.(key, payload(), native)) return;
      if (effective(cmd) === 'native') native();else this.actions.emit(event, payload());
    };
    for (const cmd of config.capabilities) {
      switch (cmd) {
        case _PlayerCommand.PlayerCommand.PlayPause:
          this.setHandler('play', () => dispatch(cmd, 'play', () => this.actions.play(), _index.Event.RemotePlay));
          this.setHandler('pause', () => dispatch(cmd, 'pause', () => this.actions.pause(), _index.Event.RemotePause));
          break;
        case _PlayerCommand.PlayerCommand.Stop:
          this.setHandler('stop', () => dispatch(cmd, 'stop', () => this.actions.stop(), _index.Event.RemoteStop));
          break;
        case _PlayerCommand.PlayerCommand.Next:
          this.setHandler('nexttrack', () => dispatch(cmd, 'next', () => this.actions.next(), _index.Event.RemoteNext));
          break;
        case _PlayerCommand.PlayerCommand.Previous:
          this.setHandler('previoustrack', () => dispatch(cmd, 'previous', () => this.actions.previous(), _index.Event.RemotePrevious));
          break;
        case _PlayerCommand.PlayerCommand.Seek:
          this.setHandler('seekto', details => {
            const position = details?.seekTime ?? 0;
            dispatch(cmd, 'seek', () => this.actions.seekTo(position), _index.Event.RemoteSeek, () => ({
              position
            }));
          });
          break;
        case _PlayerCommand.PlayerCommand.SkipForward:
          this.setHandler('seekforward', details => {
            const interval = details?.seekOffset ?? config.forwardInterval ?? 15;
            dispatch(cmd, 'skipForward', () => this.actions.seekBy(interval), _index.Event.RemoteSkipForward, () => ({
              interval
            }));
          });
          break;
        case _PlayerCommand.PlayerCommand.SkipBackward:
          this.setHandler('seekbackward', details => {
            const interval = details?.seekOffset ?? config.backwardInterval ?? 15;
            dispatch(cmd, 'skipBackward', () => this.actions.seekBy(-interval), _index.Event.RemoteSkipBackward, () => ({
              interval
            }));
          });
          break;
      }
    }
  }
  updateMetadata(item) {
    this.lastItem = item;
    if (this.session == null) return;
    if (item == null) {
      this.session.metadata = null;
      return;
    }
    // MediaMetadata is a browser global; guard for older engines/jsdom.
    const metadata = typeof MediaMetadata !== 'undefined' ? new MediaMetadata({
      title: item.title ?? '',
      artist: item.artist ?? '',
      album: item.albumTitle ?? '',
      artwork: item.artworkUrl != null ? [{
        src: (0, _AudioEngine.uriOf)(item.artworkUrl)
      }] : []
    }) : {
      title: item.title,
      artist: item.artist,
      album: item.albumTitle,
      artwork: item.artworkUrl != null ? [{
        src: (0, _AudioEngine.uriOf)(item.artworkUrl)
      }] : []
    };
    this.session.metadata = metadata;
  }
  updatePlaybackState(state) {
    if (this.session) this.session.playbackState = state;
  }
  updatePositionState(p) {
    if (this.session?.setPositionState == null) return;
    if (!Number.isFinite(p.duration) || p.duration < 0) return;
    this.session.setPositionState({
      duration: p.duration,
      position: Math.min(Math.max(0, p.position), p.duration),
      playbackRate: p.playbackRate || 1
    });
  }

  /**
   * iOS Safari only respects handlers/metadata set after audio has actually
   * started — re-apply the latest config on the first 'playing' of a session.
   */
  reassert() {
    if (!this.active) return;
    if (this.lastCommands) this.setCommands(this.lastCommands);
    this.updateMetadata(this.lastItem);
  }
  destroy() {
    this.active = false;
    this.epoch++;
    this.lastItem = null;
    if (this.session == null) return;
    for (const action of ALL_ACTIONS) this.setHandler(action, null);
    this.session.metadata = null;
    this.session.playbackState = 'none';
  }
  setHandler(action, handler) {
    try {
      this.session?.setActionHandler(action, handler);
    } catch {
      // Some browsers throw for unsupported actions — ignore.
    }
  }
}
exports.MediaSessionController = MediaSessionController;
//# sourceMappingURL=MediaSessionController.js.map