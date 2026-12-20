/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */
import { type AudioEngine, type EngineCallbacks, type ResolvedMediaItem } from './AudioEngine';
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
    registerRequestFilter(filter: (type: unknown, request: ShakaRequest) => void): void;
}
interface ShakaPlayer {
    attach(element: HTMLMediaElement): Promise<void>;
    addEventListener(type: 'buffering', listener: (event: ShakaBufferingEvent) => void): void;
    addEventListener(type: 'error', listener: (event: ShakaErrorEvent) => void): void;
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
/** HLS/DASH/live engine backed by shaka-player. Supports custom headers. */
export declare class ShakaEngine implements AudioEngine {
    private callbacks;
    private shakaLoader;
    private element;
    private player;
    private headers;
    private manifestUri;
    private loadToken;
    private liveRefresh;
    private liveRefreshGeneration;
    constructor(callbacks: EngineCallbacks, shakaLoader?: () => Promise<ShakaApi>);
    load(item: ResolvedMediaItem, opts: {
        autoplay: boolean;
        position?: number;
    }): void;
    private loadAsync;
    private emitShakaError;
    play(): void;
    private playElement;
    pause(): void;
    seekToLiveEdge(playWhenReady: boolean): void;
    stop(): void;
    seekTo(seconds: number): void;
    setVolume(volume: number): void;
    setPlaybackSpeed(rate: number): void;
    getProgress(): {
        position: number;
        duration: number;
        buffered: number;
    };
    preload(): void;
    cancelPreload(): void;
    clearCache(): void;
    destroy(): void;
    private reloadShakaManifest;
    private reloadShakaManifestAsync;
    private ensureElement;
}
export {};
//# sourceMappingURL=ShakaEngine.d.ts.map