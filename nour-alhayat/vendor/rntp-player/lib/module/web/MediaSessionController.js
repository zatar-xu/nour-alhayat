"use strict";

/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

import { Event } from "../events/index.js";
import { PlayerCommand } from "../interfaces/PlayerCommand.js";
import { uriOf } from "./engines/AudioEngine.js";
const ALL_ACTIONS = ['play', 'pause', 'stop', 'seekto', 'seekforward', 'seekbackward', 'previoustrack', 'nexttrack'];
function defaultSession() {
  return typeof navigator !== 'undefined' && 'mediaSession' in navigator ? navigator.mediaSession : null;
}

/**
 * Bridges setCommands/metadata onto the browser MediaSession API: media keys,
 * lock-screen and notification controls, now-playing widgets. Feature-detected;
 * a silent no-op where the API is missing.
 */
export class MediaSessionController {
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
        case PlayerCommand.PlayPause:
          this.setHandler('play', () => dispatch(cmd, 'play', () => this.actions.play(), Event.RemotePlay));
          this.setHandler('pause', () => dispatch(cmd, 'pause', () => this.actions.pause(), Event.RemotePause));
          break;
        case PlayerCommand.Stop:
          this.setHandler('stop', () => dispatch(cmd, 'stop', () => this.actions.stop(), Event.RemoteStop));
          break;
        case PlayerCommand.Next:
          this.setHandler('nexttrack', () => dispatch(cmd, 'next', () => this.actions.next(), Event.RemoteNext));
          break;
        case PlayerCommand.Previous:
          this.setHandler('previoustrack', () => dispatch(cmd, 'previous', () => this.actions.previous(), Event.RemotePrevious));
          break;
        case PlayerCommand.Seek:
          this.setHandler('seekto', details => {
            const position = details?.seekTime ?? 0;
            dispatch(cmd, 'seek', () => this.actions.seekTo(position), Event.RemoteSeek, () => ({
              position
            }));
          });
          break;
        case PlayerCommand.SkipForward:
          this.setHandler('seekforward', details => {
            const interval = details?.seekOffset ?? config.forwardInterval ?? 15;
            dispatch(cmd, 'skipForward', () => this.actions.seekBy(interval), Event.RemoteSkipForward, () => ({
              interval
            }));
          });
          break;
        case PlayerCommand.SkipBackward:
          this.setHandler('seekbackward', details => {
            const interval = details?.seekOffset ?? config.backwardInterval ?? 15;
            dispatch(cmd, 'skipBackward', () => this.actions.seekBy(-interval), Event.RemoteSkipBackward, () => ({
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
        src: uriOf(item.artworkUrl)
      }] : []
    }) : {
      title: item.title,
      artist: item.artist,
      album: item.albumTitle,
      artwork: item.artworkUrl != null ? [{
        src: uriOf(item.artworkUrl)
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
//# sourceMappingURL=MediaSessionController.js.map