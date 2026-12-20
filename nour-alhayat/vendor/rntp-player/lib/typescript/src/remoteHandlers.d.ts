import type { RemoteHandlers } from './interfaces/RemoteHandlers';
export declare const REMOTE_COMMAND_EVENT = "event.remote-command";
type Request = {
    id: string;
    registration: string;
    command: keyof RemoteHandlers;
    position?: number;
    interval?: number;
};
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
export declare function registerRemoteHandlers(handlers: RemoteHandlers): {
    remove(): void;
};
export declare function dispatchRemoteCommand(request: Request): Promise<void>;
export {};
//# sourceMappingURL=remoteHandlers.d.ts.map