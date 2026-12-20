"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.SleepTimerController = void 0;
/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

const FADE_TICK_MS = 250;
class SleepTimerController {
  state = null;
  timeout = null;
  fadeStartTimeout = null;
  fadeInterval = null;
  fading = false;
  constructor(hooks) {
    this.hooks = hooks;
  }
  sleepAfterTime(seconds, fadeOutSeconds) {
    this.cancel();
    const fade = Math.min(Math.max(0, fadeOutSeconds), seconds);
    this.state = {
      type: 'time',
      deadlineMs: Date.now() + seconds * 1000,
      fadeOutSeconds: fade
    };
    this.timeout = setTimeout(() => this.trigger('time'), seconds * 1000);
    if (fade > 0) {
      this.fadeStartTimeout = setTimeout(() => {
        this.fading = true;
        const original = this.hooks.getVolume();
        this.fadeInterval = setInterval(() => {
          if (this.state?.type !== 'time') return;
          const remaining = Math.max(0, this.state.deadlineMs - Date.now());
          const fraction = remaining / (fade * 1000);
          this.hooks.setEngineVolume(original * Math.min(1, fraction));
        }, FADE_TICK_MS);
      }, (seconds - fade) * 1000);
    }
  }
  sleepAfterMediaItemAtIndex(index) {
    this.cancel();
    this.state = {
      type: 'mediaItem',
      index
    };
  }

  /** Called by WebTrackPlayer when an item finishes, BEFORE auto-advancing. */
  notifyItemEnded(canonicalIndex) {
    if (this.state?.type === 'mediaItem' && this.state.index === canonicalIndex) {
      this.trigger('mediaItem');
    }
  }
  getState() {
    if (this.state == null) return null;
    if (this.state.type === 'mediaItem') return {
      ...this.state
    };
    return {
      type: 'time',
      remainingSeconds: Math.max(0, Math.round((this.state.deadlineMs - Date.now()) / 1000)),
      fadeOutSeconds: this.state.fadeOutSeconds
    };
  }
  cancel() {
    this.clearTimers();
    if (this.fading) {
      this.hooks.setEngineVolume(this.hooks.getVolume());
      this.fading = false;
    }
    this.state = null;
  }
  destroy() {
    this.cancel();
  }
  trigger(type) {
    this.clearTimers();
    this.hooks.pause();
    if (this.fading || type === 'time') {
      this.hooks.setEngineVolume(this.hooks.getVolume());
      this.fading = false;
    }
    this.state = null;
    this.hooks.onTriggered(type);
  }
  clearTimers() {
    if (this.timeout) clearTimeout(this.timeout);
    if (this.fadeStartTimeout) clearTimeout(this.fadeStartTimeout);
    if (this.fadeInterval) clearInterval(this.fadeInterval);
    this.timeout = null;
    this.fadeStartTimeout = null;
    this.fadeInterval = null;
  }
}
exports.SleepTimerController = SleepTimerController;
//# sourceMappingURL=SleepTimerController.js.map