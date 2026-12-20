"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.DefaultEngineProvider = void 0;
exports.sniffStreamKind = sniffStreamKind;
var _AudioEngine = require("./AudioEngine.js");
var _HtmlAudioEngine = require("./HtmlAudioEngine.js");
var _ShakaEngine = require("./ShakaEngine.js");
/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

const HLS_MIME = /application\/(x-mpegurl|vnd\.apple\.mpegurl)/i;
const DASH_MIME = /application\/dash\+xml/i;
function sniffStreamKind(item) {
  if (item.mimeType) {
    if (HLS_MIME.test(item.mimeType)) return 'hls';
    if (DASH_MIME.test(item.mimeType)) return 'dash';
    return null; // explicit mimeType wins over extension sniffing
  }
  const path = (0, _AudioEngine.uriOf)(item.url).split(/[?#]/, 1)[0].toLowerCase();
  if (path.endsWith('.m3u8')) return 'hls';
  if (path.endsWith('.mpd')) return 'dash';
  return null;
}
function canPlayHlsNatively() {
  const el = document.createElement('audio');
  return el.canPlayType('application/vnd.apple.mpegurl') !== '';
}

/**
 * One engine instance per kind, lazily constructed. HLS prefers the native
 * element where supported (Safari), matching AVFoundation behavior on iOS.
 *
 * Each cached engine captures the `callbacks` from its first `engineFor` call
 * and reuses them; subsequent calls ignore the passed `callbacks`. This is safe
 * because a single {@link WebTrackPlayer} owns one provider and always passes
 * the same stable callbacks object — do not share one provider across players.
 */
class DefaultEngineProvider {
  html = null;
  shaka = null;
  engineFor(item, callbacks) {
    const kind = sniffStreamKind(item);
    const needsShaka = kind === 'dash' || kind === 'hls' && !canPlayHlsNatively() || (0, _AudioEngine.headersOf)(item.url) != null;
    if (needsShaka) {
      if (!this.shaka) this.shaka = new _ShakaEngine.ShakaEngine(callbacks);
      return this.shaka;
    }
    if (!this.html) this.html = new _HtmlAudioEngine.HtmlAudioEngine(callbacks);
    return this.html;
  }
  destroy() {
    this.html?.destroy();
    this.shaka?.destroy();
    this.html = null;
    this.shaka = null;
  }
}
exports.DefaultEngineProvider = DefaultEngineProvider;
//# sourceMappingURL=resolveEngine.js.map