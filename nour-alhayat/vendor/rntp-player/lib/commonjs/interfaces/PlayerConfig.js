"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.DEFAULT_PLAYER_CONFIG = exports.DEFAULT_CAST_RECEIVER_APP_ID = exports.DEFAULT_CACHE_CONFIG = exports.DEFAULT_ANDROID_PLAYER_CONFIG = void 0;
/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

const DEFAULT_CACHE_CONFIG = exports.DEFAULT_CACHE_CONFIG = {
  maxSizeBytes: 500 * 1024 * 1024
};

/**
 * Use this as the `cast` receiver app ID to enable Chromecast with Google's
 * Default Media Receiver — no custom receiver registration required.
 */
const DEFAULT_CAST_RECEIVER_APP_ID = exports.DEFAULT_CAST_RECEIVER_APP_ID = 'CC1AD845';

/**
 * Where a live item resumes on an explicit Play request.
 * @since 5.7.0
 */

/** Defaults for Android-specific config. */

const DEFAULT_ANDROID_PLAYER_CONFIG = exports.DEFAULT_ANDROID_PLAYER_CONFIG = {
  wakeMode: 'none',
  skipSilenceEnabled: false,
  taskRemovedBehavior: 'continue',
  autoStartJs: false
};
/** Defaults for top-level player config. TS is the source of truth. */
const DEFAULT_PLAYER_CONFIG = exports.DEFAULT_PLAYER_CONFIG = {
  contentType: 'music',
  handleAudioBecomingNoisy: true,
  autoUpdateMetadataFromStream: true,
  audioMixing: 'exclusive',
  liveResumeBehavior: 'position',
  android: DEFAULT_ANDROID_PLAYER_CONFIG
};

/**
 * Remote control and media-session command configuration (lock screen, notification,
 * Android Auto, and similar surfaces).
 *
 * @remarks
 * This configures **native** behavior. With `handling: 'native'` (default), actions
 * run without JavaScript. Android persists capabilities and skip intervals; handling
 * and per-command handling belong to the current runtime and are never persisted.
 * `handling: 'js'` / `'hybrid'` emit events when a usable runtime exists. Remote
 * commands never start a cold Android runtime; a cold JS-authority command instead
 * executes natively and is not replayed to JavaScript later.
 */
//# sourceMappingURL=PlayerConfig.js.map