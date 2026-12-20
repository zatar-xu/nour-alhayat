/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */
import { type AudioEngine, type EngineCallbacks, type ResolvedMediaItem } from './AudioEngine';
/**
 * Default engine: one detached HTMLAudioElement, zero dependencies.
 * Plays progressive audio everywhere and HLS natively on Safari.
 */
export declare class HtmlAudioEngine implements AudioEngine {
    private callbacks;
    private element;
    private pendingStartPosition;
    private liveRefresh;
    private liveRefreshGeneration;
    constructor(callbacks: EngineCallbacks);
    load(item: ResolvedMediaItem, opts: {
        autoplay: boolean;
        position?: number;
    }): void;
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
    private ensureElement;
    private seekElementToLiveEdge;
    private finishLiveRefresh;
}
//# sourceMappingURL=HtmlAudioEngine.d.ts.map