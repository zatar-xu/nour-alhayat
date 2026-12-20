/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */
/**
 * Normalized error category indicating whether a retry is likely to help.
 *
 * - `'network'` — transient connectivity issue (timeout, connection lost). Retryable.
 * - `'source'` — the media itself is bad (404, unsupported format, DRM). Not retryable.
 * - `'renderer'` — decoder or audio output failure. Not retryable.
 * - `'play-not-permitted'` — web only: the browser's autoplay policy rejected
 *   `play()` without a user gesture. The player stays paused; calling
 *   {@link play} from a user gesture succeeds.
 * - `'controller-connection-failed'` — Android only: the controller connection or
 *   configuration failed, timed out, or disconnected. Recover with {@link destroy}
 *   followed by {@link setupPlayer}; {@link retry} does not reconnect the controller.
 * - `'unknown'` — could not be classified.
 *
 * @since 5.6.0 added `'play-not-permitted'`
 * @since 5.11.0 added `'controller-connection-failed'`
 */
export type PlaybackErrorCode = 'network' | 'source' | 'renderer' | 'play-not-permitted' | 'controller-connection-failed' | 'unknown';
export interface PlaybackErrorEvent {
    code: PlaybackErrorCode;
    message: string;
}
//# sourceMappingURL=PlaybackError.d.ts.map