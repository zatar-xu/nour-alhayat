/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

import {
  headersOf,
  uriOf,
  type AudioEngine,
  type EngineCallbacks,
  type ResolvedMediaItem,
} from './AudioEngine';

interface ShakaError {
  category?: number;
  code?: string | number;
}

interface ShakaBufferingEvent {
  buffering: boolean;
}

interface ShakaErrorEvent {
  detail: ShakaError;
}

interface ShakaRequest {
  headers: Record<string, string>;
}

interface ShakaNetworkingEngine {
  clearAllRequestFilters?(): void;
  registerRequestFilter(
    filter: (type: unknown, request: ShakaRequest) => void
  ): void;
}

interface ShakaPlayer {
  attach(element: HTMLMediaElement): Promise<void>;
  addEventListener(
    type: 'buffering',
    listener: (event: ShakaBufferingEvent) => void
  ): void;
  addEventListener(
    type: 'error',
    listener: (event: ShakaErrorEvent) => void
  ): void;
  getNetworkingEngine(): ShakaNetworkingEngine;
  load(uri: string, startTime?: number | null): Promise<void>;
  isLive(): boolean;
  goToLive(): void;
  unload?(): Promise<void>;
  destroy?(): Promise<void>;
}

interface ShakaPlayerConstructor {
  new (): ShakaPlayer;
  isBrowserSupported(): boolean;
}

interface ShakaApi {
  Player: ShakaPlayerConstructor;
}

interface ShakaImportedApi extends ShakaApi {
  polyfill: { installAll(): void };
}

type ShakaModule = ShakaImportedApi & { default?: ShakaImportedApi };

let shakaModulePromise: Promise<ShakaImportedApi> | null = null;

/**
 * Lazily imports shaka-player (optional peer dependency). Never imported at
 * module scope — non-shaka users pay zero bundle cost and SSR never sees it.
 */
function ensureShaka(): Promise<ShakaImportedApi> {
  if (!shakaModulePromise) {
    // Optional peer dependency: @ts-ignore (not @ts-expect-error, which flips to
    // an "unused" error once shaka is installed) tolerates it absent or present.
    // @ts-ignore
    shakaModulePromise = import('shaka-player').then((mod) => {
      const shaka =
        (mod as unknown as ShakaModule).default ??
        (mod as unknown as ShakaModule);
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
export class ShakaEngine implements AudioEngine {
  private element: HTMLAudioElement | null = null;
  private player: ShakaPlayer | null = null;
  private headers: Record<string, string> | undefined;
  private manifestUri: string | null = null;
  private loadToken = 0;
  private liveRefresh: { generation: number; playWhenReady: boolean } | null =
    null;
  private liveRefreshGeneration = 0;

  constructor(
    private callbacks: EngineCallbacks,
    private shakaLoader: () => Promise<ShakaApi> = ensureShaka
  ) {}

  load(
    item: ResolvedMediaItem,
    opts: { autoplay: boolean; position?: number }
  ): void {
    this.liveRefresh = null;
    this.manifestUri = uriOf(item.url);
    const token = ++this.loadToken;
    this.callbacks.onStateChange('loading');
    void this.loadAsync(item, opts, token);
  }

  private async loadAsync(
    item: ResolvedMediaItem,
    opts: { autoplay: boolean; position?: number },
    token: number
  ): Promise<void> {
    let shaka: ShakaApi;
    try {
      shaka = await this.shakaLoader();
    } catch (e) {
      this.callbacks.onError({
        code: 'source',
        message:
          '@nour/rntp-player (web): this media requires the shaka-player engine ' +
          '(HLS/DASH or custom headers). Install the optional peer dependency: ' +
          `yarn add shaka-player. (${e instanceof Error ? e.message : String(e)})`,
      });
      return;
    }
    if (token !== this.loadToken) return; // superseded by a newer load
    try {
      const el = this.ensureElement();
      if (!this.player) {
        this.player = new shaka.Player();
        await this.player.attach(el);
        this.player.addEventListener('buffering', (event) => {
          this.callbacks.onStateChange(event.buffering ? 'buffering' : 'ready');
        });
        this.player.addEventListener('error', (event) => {
          this.emitShakaError(event.detail);
        });
      }
      this.headers = headersOf(item.url);
      this.player.getNetworkingEngine().clearAllRequestFilters?.();
      this.player
        .getNetworkingEngine()
        .registerRequestFilter((_type, request) => {
          if (this.headers) Object.assign(request.headers, this.headers);
        });
      await this.player.load(uriOf(item.url), opts.position ?? null);
      if (token !== this.loadToken) return;
      this.callbacks.onStateChange('ready');
      if (opts.autoplay) this.play();
    } catch (e) {
      if (token !== this.loadToken) return;
      this.emitShakaError(e);
    }
  }

  private emitShakaError(error: unknown): void {
    // shaka.util.Error categories: 1 = NETWORK, 2 = TEXT, 3 = MEDIA, 4 = MANIFEST...
    const category = (error as ShakaError | null | undefined)?.category;
    this.callbacks.onError({
      code: category === 1 ? 'network' : category === 3 ? 'renderer' : 'source',
      message: `shaka error ${
        (error as ShakaError | null | undefined)?.code ?? ''
      }`.trim(),
    });
  }

  play(): void {
    if (this.liveRefresh) {
      this.liveRefresh.playWhenReady = true;
      return;
    }
    this.playElement();
  }

  private playElement(): void {
    const el = this.element;
    if (el == null) return;
    void el.play()?.catch((error: unknown) => {
      const isNotAllowed =
        error instanceof DOMException && error.name === 'NotAllowedError';
      this.callbacks.onError({
        code: isNotAllowed ? 'play-not-permitted' : 'unknown',
        message: error instanceof Error ? error.message : String(error),
      });
    });
  }

  pause(): void {
    if (this.liveRefresh) this.liveRefresh.playWhenReady = false;
    this.element?.pause();
  }

  seekToLiveEdge(playWhenReady: boolean): void {
    if (this.player?.isLive() === true) {
      this.player.goToLive();
      if (playWhenReady) this.play();
      return;
    }
    this.reloadShakaManifest(playWhenReady);
  }

  stop(): void {
    this.liveRefresh = null;
    // Pause the element synchronously — shaka's unload() is async and would
    // otherwise let the stream keep playing for a frame or two after stop().
    this.element?.pause();
    void this.player?.unload!();
    this.callbacks.onStateChange('idle');
  }

  seekTo(seconds: number): void {
    if (this.element) this.element.currentTime = seconds;
  }

  setVolume(volume: number): void {
    if (this.element) this.element.volume = volume;
  }

  setPlaybackSpeed(rate: number): void {
    if (this.element) this.element.playbackRate = rate;
  }

  getProgress(): { position: number; duration: number; buffered: number } {
    const el = this.element;
    if (el == null) return { position: 0, duration: 0, buffered: 0 };
    const position = el.currentTime;
    const duration = Number.isFinite(el.duration) ? el.duration : 0;
    let buffered = 0;
    for (let i = 0; i < el.buffered.length; i++) {
      if (el.buffered.start(i) <= position && position <= el.buffered.end(i)) {
        buffered = el.buffered.end(i);
        break;
      }
    }
    return { position, duration, buffered };
  }

  preload(): void {}
  cancelPreload(): void {}
  clearCache(): void {}

  destroy(): void {
    this.liveRefresh = null;
    this.manifestUri = null;
    void this.player?.destroy!();
    this.player = null;
    this.element = null;
  }

  private reloadShakaManifest(playWhenReady: boolean): void {
    if (this.player == null || this.manifestUri == null) return;
    if (this.liveRefresh) {
      this.liveRefresh.playWhenReady = playWhenReady;
      return;
    }
    const generation = ++this.liveRefreshGeneration;
    this.liveRefresh = { generation, playWhenReady };
    void this.reloadShakaManifestAsync(this.manifestUri, generation);
  }

  private async reloadShakaManifestAsync(
    manifestUri: string,
    generation: number
  ): Promise<void> {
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
    if (playWhenReady) this.playElement();
    else this.element?.pause();
  }

  private ensureElement(): HTMLAudioElement {
    if (this.element) return this.element;
    const el = document.createElement('audio');
    el.id = 'rntp-player-shaka';
    el.addEventListener('ended', () => this.callbacks.onEnded());
    el.addEventListener('timeupdate', () =>
      this.callbacks.onTimeUpdate(el.currentTime)
    );
    el.addEventListener('playing', () => this.callbacks.onStateChange('ready'));
    el.addEventListener('waiting', () =>
      this.callbacks.onStateChange('buffering')
    );
    this.element = el;
    return el;
  }
}
