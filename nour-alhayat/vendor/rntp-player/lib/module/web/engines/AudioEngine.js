"use strict";

/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

/**
 * A MediaItem after `src/audio.ts` URL resolution: `url`/`artworkUrl` are
 * canonical strings or `{ uri, headers }` objects — never `require()` numbers.
 */

/** Extracts the plain URI string from a resolved URL. */
export function uriOf(url) {
  return typeof url === 'string' ? url : url.uri;
}

/** Extracts headers from a resolved URL, if any. */
export function headersOf(url) {
  return typeof url === 'string' ? undefined : url.headers;
}

/**
 * Internal engine state. WebTrackPlayer maps this (plus playWhenReady intent)
 * onto the public PlaybackState — the RNTP state machine lives in one place,
 * above the engines.
 */

/** Engine → player notifications. Injected at engine construction. */

/**
 * The playback engine boundary. Engines privately own their
 * HTMLAudioElement(s) — nothing above this interface touches an element.
 * This is what keeps dual-element gapless and per-engine caching
 * retrofittable without touching WebTrackPlayer.
 */

/** Creates/caches engines per item. The default provider lives in resolveEngine.ts. */
//# sourceMappingURL=AudioEngine.js.map