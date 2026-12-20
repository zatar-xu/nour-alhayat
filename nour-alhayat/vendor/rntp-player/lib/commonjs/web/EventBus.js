"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.EventBus = void 0;
/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

/**
 * Minimal typed event emitter for the web backend. `src/audio.ts` routes
 * `addEventListener` here on web instead of `NativeEventEmitter`, so events
 * work regardless of react-native-web's emitter internals.
 */
class EventBus {
  listeners = new Map();
  addListener(event, listener) {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener);
    return {
      remove: () => {
        this.listeners.get(event)?.delete(listener);
      }
    };
  }
  emit(event, payload) {
    for (const listener of Array.from(this.listeners.get(event) ?? [])) {
      try {
        listener(payload);
      } catch (e) {
        console.error(`@nour/rntp-player: error in '${event}' listener`, e);
      }
    }
  }
  removeAllListeners() {
    this.listeners.clear();
  }
}
exports.EventBus = EventBus;
//# sourceMappingURL=EventBus.js.map