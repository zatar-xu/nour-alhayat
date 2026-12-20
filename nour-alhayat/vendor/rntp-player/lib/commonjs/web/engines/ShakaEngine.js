"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.ShakaEngine = void 0;
var _AudioEngine = require("./AudioEngine.js");
function _interopRequireWildcard(e, t) { if ("function" == typeof WeakMap) var r = new WeakMap(), n = new WeakMap(); return (_interopRequireWildcard = function (e, t) { if (!t && e && e.__esModule) return e; var o, i, f = { __proto__: null, default: e }; if (null === e || "object" != typeof e && "function" != typeof e) return f; if (o = t ? n : r) { if (o.has(e)) return o.get(e); o.set(e, f); } for (const t in e) "default" !== t && {}.hasOwnProperty.call(e, t) && ((i = (o = Object.defineProperty) && Object.getOwnPropertyDescriptor(e, t)) && (i.get || i.set) ? o(f, t, i) : f[t] = e[t]); return f; })(e, t); } /**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */
let shakaModulePromise = null;

/**
 * Lazily imports shaka-player (optional peer dependency). Never imported at
 * module scope — non-shaka users pay zero bundle cost and SSR never sees it.
 */
function ensureShaka() {
  if (!shakaModulePromise) {
    // Optional peer dependency: @ts-ignore (not @ts-expect-error, which flips to
    // an "unused" error once shaka is installed) tolerates it absent or present.
    // @ts-ignore
    shakaModulePromise = Promise.resolve().then(() => _interopRequireWildcard(require('shaka-player'))).then(mod => {
      const shaka = mod.default ?? mod;
      shaka.polyfill.installAll();
      if (!shaka.Player.isBrowserSupported()) {
        throw new Error('shaka-player reports this browser as unsupported.');
      }
      return shaka;
    });
    shakaModulePromise.catch(() => {
      shakaModulePromise = null; // allow retry after install
    });
  }
  return shakaModulePromise;
}

/** HLS/DASH/live engine backed by shaka-player. Supports custom headers. */
class ShakaEngine {
  element = null;
  player = null;
  manifestUri = null;
  loadToken = 0;
  liveRefresh = null;
  liveRefreshGeneration = 0;
  constructor(callbacks, shakaLoader = ensureShaka) {
    this.callbacks = callbacks;
    this.shakaLoader = shakaLoader;
  }
  load(item, opts) {
    this.liveRefresh = null;
    this.manifestUri = (0, _AudioEngine.uriOf)(item.url);
    const token = ++this.loadToken;
    this.callbacks.onStateChange('loading');
    void this.loadAsync(item, opts, token);
  }
  async loadAsync(item, opts, token) {
    let shaka;
    try {
      shaka = await this.shakaLoader();
    } catch (e) {
      this.callbacks.onError({
        code: 'source',
        message: '@nour/rntp-player (web): this media requires the shaka-player engine ' + '(HLS/DASH or custom headers). Install the optional peer dependency: ' + `yarn add shaka-player. (${e instanceof Error ? e.message : String(e)})`
      });
      return;
    }
    if (token !== this.loadToken) return; // superseded by a newer load
    try {
      const el = this.ensureElement();
      if (!this.player) {
        this.player = new shaka.Player();
        await this.player.attach(el);
        this.player.addEventListener('buffering', event => {
          this.callbacks.onStateChange(event.buffering ? 'buffering' : 'ready');
        });
        this.player.addEventListener('error', event => {
          this.emitShakaError(event.detail);
        });
      }
      this.headers = (0, _AudioEngine.headersOf)(item.url);
      this.player.getNetworkingEngine().clearAllRequestFilters?.();
      this.player.getNetworkingEngine().registerRequestFilter((_type, request) => {
        if (this.headers) Object.assign(request.headers, this.headers);
      });
      await this.player.load((0, _AudioEngine.uriOf)(item.url), opts.position ?? null);
      if (token !== this.loadToken) return;
      this.callbacks.onStateChange('ready');
      if (opts.autoplay) this.play();
    } catch (e) {
      if (token !== this.loadToken) return;
      this.emitShakaError(e);
    }
  }
  emitShakaError(error) {
    // shaka.util.Error categories: 1 = NETWORK, 2 = TEXT, 3 = MEDIA, 4 = MANIFEST...
    const category = error?.category;
    this.callbacks.onError({
      code: category === 1 ? 'network' : category === 3 ? 'renderer' : 'source',
      message: `shaka error ${error?.code ?? ''}`.trim()
    });
  }
  play() {
    if (this.liveRefresh) {
      this.liveRefresh.playWhenReady = true;
      return;
    }
    this.playElement();
  }
  playElement() {
    const el = this.element;
    if (el == null) return;
    void el.play()?.catch(error => {
      const isNotAllowed = error instanceof DOMException && error.name === 'NotAllowedError';
      this.callbacks.onError({
        code: isNotAllowed ? 'play-not-permitted' : 'unknown',
        message: error instanceof Error ? error.message : String(error)
      });
    });
  }
  pause() {
    if (this.liveRefresh) this.liveRefresh.playWhenReady = false;
    this.element?.pause();
  }
  seekToLiveEdge(playWhenReady) {
    if (this.player?.isLive() === true) {
      this.player.goToLive();
      if (playWhenReady) this.play();
      return;
    }
    this.reloadShakaManifest(playWhenReady);
  }
  stop() {
    this.liveRefresh = null;
    // Pause the element synchronously — shaka's unload() is async and would
    // otherwise let the stream keep playing for a frame or two after stop().
    this.element?.pause();
    void this.player?.unload();
    this.callbacks.onStateChange('idle');
  }
  seekTo(seconds) {
    if (this.element) this.element.currentTime = seconds;
  }
  setVolume(volume) {
    if (this.element) this.element.volume = volume;
  }
  setPlaybackSpeed(rate) {
    if (this.element) this.element.playbackRate = rate;
  }
  getProgress() {
    const el = this.element;
    if (el == null) return {
      position: 0,
      duration: 0,
      buffered: 0
    };
    const position = el.currentTime;
    const duration = Number.isFinite(el.duration) ? el.duration : 0;
    let buffered = 0;
    for (let i = 0; i < el.buffered.length; i++) {
      if (el.buffered.start(i) <= position && position <= el.buffered.end(i)) {
        buffered = el.buffered.end(i);
        break;
      }
    }
    return {
      position,
      duration,
      buffered
    };
  }
  preload() {}
  cancelPreload() {}
  clearCache() {}
  destroy() {
    this.liveRefresh = null;
    this.manifestUri = null;
    void this.player?.destroy();
    this.player = null;
    this.element = null;
  }
  reloadShakaManifest(playWhenReady) {
    if (this.player == null || this.manifestUri == null) return;
    if (this.liveRefresh) {
      this.liveRefresh.playWhenReady = playWhenReady;
      return;
    }
    const generation = ++this.liveRefreshGeneration;
    this.liveRefresh = {
      generation,
      playWhenReady
    };
    void this.reloadShakaManifestAsync(this.manifestUri, generation);
  }
  async reloadShakaManifestAsync(manifestUri, generation) {
    const player = this.player;
    if (!player) return;
    try {
      await player.load(manifestUri);
      if (this.liveRefresh?.generation !== generation) return;
      if (player.isLive() === true) player.goToLive();
    } catch (error) {
      if (this.liveRefresh?.generation !== generation) return;
      this.emitShakaError(error);
      this.liveRefresh = null;
      return;
    }
    if (this.liveRefresh?.generation !== generation) return;
    const playWhenReady = this.liveRefresh.playWhenReady;
    this.liveRefresh = null;
    if (playWhenReady) this.playElement();else this.element?.pause();
  }
  ensureElement() {
    if (this.element) return this.element;
    const el = document.createElement('audio');
    el.id = 'rntp-player-shaka';
    el.addEventListener('ended', () => this.callbacks.onEnded());
    el.addEventListener('timeupdate', () => this.callbacks.onTimeUpdate(el.currentTime));
    el.addEventListener('playing', () => this.callbacks.onStateChange('ready'));
    el.addEventListener('waiting', () => this.callbacks.onStateChange('buffering'));
    this.element = el;
    return el;
  }
}
exports.ShakaEngine = ShakaEngine;
//# sourceMappingURL=ShakaEngine.js.map