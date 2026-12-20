/**
 * A remote transport press accepted by a registered handler.
 * @since 5.11.0
 */
export interface RemoteCommand {
    /**
     * Run the original native operation once, with its captured arguments.
     * The token expires five seconds after the press and is cancelled by registration
     * replacement/removal, destroy, disconnection, service death or output transfer.
     * It acts on the current queue and position of that playback lifetime.
     * @since 5.11.0
     */
    performDefault(): void;
}
/**
 * A seek request.
 * @since 5.11.0
 */
export interface RemoteSeekCommand extends RemoteCommand {
    /**
     * Requested position in seconds.
     * @since 5.11.0
     */
    readonly position: number;
}
/**
 * A skip request.
 * @since 5.11.0
 */
export interface RemoteSkipCommand extends RemoteCommand {
    /**
     * Native skip interval in seconds, captured at the press.
     * @since 5.11.0
     */
    readonly interval: number;
}
/**
 * Consumes an accepted press unless it calls performDefault. Overflow presses run
 * natively without calling the handler; see registerRemoteHandlers.
 * Throws and rejected promises are logged and consume the press, with no native retry.
 * Return a promise for asynchronous work and call performDefault before it settles:
 * on Android a backgrounded app's timers only run while that promise is pending, and
 * the default expires five seconds after the press.
 * @since 5.11.0
 */
export type RemoteHandler<C extends RemoteCommand = RemoteCommand> = (command: C) => void | Promise<void>;
/**
 * The complete set of handlers for one registration. Play and pause are separate.
 * Capabilities and skip intervals still come from setCommands.
 * @since 5.11.0
 */
export interface RemoteHandlers {
    /** @since 5.11.0 */
    play?: RemoteHandler;
    /** @since 5.11.0 */
    pause?: RemoteHandler;
    /** @since 5.11.0 */
    stop?: RemoteHandler;
    /** @since 5.11.0 */
    next?: RemoteHandler;
    /** @since 5.11.0 */
    previous?: RemoteHandler;
    /** @since 5.11.0 */
    seek?: RemoteHandler<RemoteSeekCommand>;
    /** @since 5.11.0 */
    skipForward?: RemoteHandler<RemoteSkipCommand>;
    /** @since 5.11.0 */
    skipBackward?: RemoteHandler<RemoteSkipCommand>;
}
//# sourceMappingURL=RemoteHandlers.d.ts.map