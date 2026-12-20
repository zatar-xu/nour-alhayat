/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */
import type { BrowseTreeInfo } from '../interfaces/BrowseTree';
import { EventBus } from './EventBus';
import { MediaSessionController } from './MediaSessionController';
import { type EngineProvider, type ResolvedMediaItem } from './engines/AudioEngine';
interface WebTrackPlayerOptions {
    /** Injected by tests; defaults to {@link DefaultEngineProvider}. */
    engineProvider?: EngineProvider;
    /** Injected by tests; defaults to navigator.mediaSession. */
    mediaSession?: ConstructorParameters<typeof MediaSessionController>[1];
}
/**
 * Pure-TS implementation of the native module Spec for the web platform.
 * Receives already-resolved payloads from src/audio.ts.
 */
export declare class WebTrackPlayer {
    readonly eventBus: EventBus;
    private queue;
    private provider;
    private injectedProvider;
    private engine;
    private engineGeneration;
    private isSetup;
    private playWhenReady;
    private liveResumeBehavior;
    private engineState;
    private repeatMode;
    private volume;
    private speed;
    private lastEmittedState;
    private lastEmittedPlaying;
    private warned;
    private lastProgressEmitMs;
    private mediaSession;
    private firstPlayingSeen;
    private remoteCommands;
    private sleepTimer;
    private engineCallbacks;
    constructor(options?: WebTrackPlayerOptions);
    setupPlayer(config: Record<string, unknown>): void;
    destroy(): void;
    play(): void;
    pause(): void;
    seekToLiveEdge(): void;
    stop(): void;
    seekTo(position: number): void;
    seekBy(offset: number): void;
    skipToNext(): void;
    skipToPrevious(): void;
    skipToIndex(index: number): void;
    retry(): void;
    setPlaybackSpeed(speed: number): void;
    setPlaybackPitch(_pitch: number): void;
    setVolume(volume: number): void;
    setMediaItem(mediaItem: ResolvedMediaItem): void;
    setMediaItems(mediaItems: ResolvedMediaItem[], startIndex: number): void;
    addMediaItem(mediaItem: ResolvedMediaItem): void;
    addMediaItems(mediaItems: ResolvedMediaItem[]): void;
    insertMediaItem(index: number, mediaItem: ResolvedMediaItem): void;
    insertMediaItems(index: number, mediaItems: ResolvedMediaItem[]): void;
    removeMediaItem(index: number): void;
    removeMediaItems(fromIndex: number, toIndex: number): void;
    clear(): void;
    replaceMediaItem(index: number, mediaItem: ResolvedMediaItem): void;
    moveMediaItem(fromIndex: number, toIndex: number): void;
    updateMetadata(index: number, metadata: Partial<Pick<ResolvedMediaItem, 'title' | 'artist' | 'albumTitle' | 'artworkUrl'>>): void;
    getPlaybackState(): string;
    isPlaying(): boolean;
    getProgress(): {
        position: number;
        duration: number;
        buffered: number;
        cached: number;
    };
    getPlaybackSpeed(): number;
    getVolume(): number;
    getActiveMediaItem(): ResolvedMediaItem | null;
    getActiveMediaItemIndex(): number | null;
    getQueue(): ResolvedMediaItem[];
    getRepeatMode(): string;
    setRepeatMode(mode: string): void;
    isShuffleEnabled(): boolean;
    setShuffleEnabled(enabled: boolean): void;
    setCommands(commands: Record<string, unknown>): void;
    setRemoteHandlers(registration: string, commands: string[]): void;
    acceptRemoteCommand(id: string, registration: string, accept: boolean): boolean;
    performRemoteDefault(id: string): void;
    consumeRemoteCommand(id: string): void;
    completeHeadlessTask(_token: string): void;
    setBrowseTree(_categories: unknown[]): void;
    getBrowseTreeInfo(): BrowseTreeInfo;
    updateProgressSyncHeaders(_headers: Record<string, string>): void;
    preload(item: ResolvedMediaItem, _duration: number): void;
    cancelPreload(item: ResolvedMediaItem): void;
    clearCache(): void;
    sleepAfterTime(seconds: number, fadeOutSeconds: number): void;
    sleepAfterMediaItemAtIndex(index: number): void;
    getSleepTimer(): Record<string, unknown> | null;
    cancelSleepTimer(): void;
    addListener(_eventType: string): void;
    removeListeners(_count: number): void;
    private requireSetup;
    private loadCurrent;
    private engineForItem;
    private afterCurrentRemoved;
    private handleEngineState;
    private handleEnded;
    private handleEngineError;
    private handleTimeUpdate;
    private mapState;
    private emitDerivedState;
    private emitQueueChanged;
    private emitTransition;
    private emitMetadataChanged;
    private warnOnce;
}
export {};
//# sourceMappingURL=WebTrackPlayer.d.ts.map