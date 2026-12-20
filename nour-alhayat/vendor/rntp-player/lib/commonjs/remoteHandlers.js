"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.REMOTE_COMMAND_EVENT = void 0;
exports.dispatchRemoteCommand = dispatchRemoteCommand;
exports.registerRemoteHandlers = registerRemoteHandlers;
var _trackPlayerModule = require("./trackPlayerModule");
const REMOTE_COMMAND_EVENT = exports.REMOTE_COMMAND_EVENT = 'event.remote-command';
let nextRegistration = 0;
let active;

/**
 * Replaces the runtime's complete remote-handler registration and returns an
 * idempotent remover. Removing an older registration never clears its replacement;
 * removing the current one leaves no handlers and restores no previous registration.
 *
 * @remarks
 * Register synchronously in registerPlaybackSession, before its first await, so
 * handlers also exist in headless starts, and call setupPlayer there too.
 * Registration before setup records intent;
 * Android activates it after the runtime's controller finishes startup; iOS and
 * web activate it after setup. Destroy suspends it until the next setup, retaining
 * the requested capabilities and skip intervals. Registrations are never persisted.
 *
 * Per command, a handler takes precedence over legacy handling, then native handling.
 * Handled presses emit no Remote event and bypass registerBackgroundEventHandler.
 * At most 32 presses can be live, pending acceptance or already accepted, for five
 * seconds after each press. Overflow runs the native operation without calling
 * the handler.
 * Android always uses the existing headless task, including in the foreground, and
 * awaits returned promises. Its five-second execution window starts at native task
 * start; expiry does not cancel JavaScript. A busy runtime can miss acceptance.
 *
 * performDefault preserves the original operation: Android system Previous may
 * restart according to Media3's threshold and live-media rules; item navigation has
 * no position-based restart threshold. iOS and web Previous keep their three-second
 * restart threshold. Indexed queue selection, browse queue changes, RNTP API calls and
 * receiver-side Cast controls remain outside interception. After an Android Auto browse
 * selection installs its queue, the Play that follows reaches the play handler; CarPlay
 * browse selection plays directly. iOS transport uses MPRemoteCommandCenter; web transport requires a
 * browser MediaSession action. Unsupported browser actions are harmless no-ops.
 *
 * Requires the 5.11.0+ iOS, Android or web adapter; an unsupported platform
 * implementation throws before retaining handlers. Full reload is supported; bootstrap changes
 * under Fast Refresh require registration disposal or a full reload.
 * @since 5.11.0
 */
function registerRemoteHandlers(handlers) {
  if (typeof _trackPlayerModule.TrackPlayer.setRemoteHandlers !== 'function' || typeof _trackPlayerModule.TrackPlayer.acceptRemoteCommand !== 'function' || typeof _trackPlayerModule.TrackPlayer.performRemoteDefault !== 'function' || typeof _trackPlayerModule.TrackPlayer.consumeRemoteCommand !== 'function') {
    throw new Error('@nour/rntp-player: registerRemoteHandlers requires a platform adapter from 5.11.0 or later; update the native binary or web backend.');
  }
  const registration = {
    token: String(++nextRegistration),
    handlers: {
      ...handlers
    }
  };
  const keys = Object.keys(registration.handlers).filter(key => typeof registration.handlers[key] === 'function');
  active = registration;
  _trackPlayerModule.TrackPlayer.setRemoteHandlers(registration.token, keys);
  return {
    remove() {
      if (active !== registration) return;
      active = undefined;
      _trackPlayerModule.TrackPlayer.setRemoteHandlers(registration.token, []);
    }
  };
}
async function dispatchRemoteCommand(request) {
  const handler = active?.token === request.registration ? active.handlers[request.command] : undefined;
  if (!_trackPlayerModule.TrackPlayer.acceptRemoteCommand(request.id, request.registration, typeof handler === 'function') || !handler) {
    return;
  }
  let used = false;
  try {
    await handler({
      position: request.position,
      interval: request.interval,
      performDefault() {
        if (used) return;
        used = true;
        _trackPlayerModule.TrackPlayer.performRemoteDefault(request.id);
      }
    });
  } catch (error) {
    used = true;
    _trackPlayerModule.TrackPlayer.consumeRemoteCommand(request.id);
    console.error(error);
  }
}
//# sourceMappingURL=remoteHandlers.js.map