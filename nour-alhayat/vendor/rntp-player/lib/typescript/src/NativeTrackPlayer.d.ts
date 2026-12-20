/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */
import type { TurboModule } from 'react-native';
import type { UnsafeObject } from './codegenTypes';
export interface Spec extends TurboModule {
    setupPlayer(config: UnsafeObject): void;
    completeHeadlessTask(token: string): void;
    setRemoteHandlers(registration: string, commands: ReadonlyArray<string>): void;
    acceptRemoteCommand(id: string, registration: string, accept: boolean): boolean;
    performRemoteDefault(id: string): void;
    consumeRemoteCommand(id: string): void;
    play(): void;
    pause(): void;
    stop(): void;
    seekTo(position: number): void;
    seekToLiveEdge(): void;
    seekBy(offset: number): void;
    skipToNext(): void;
    skipToPrevious(): void;
    skipToIndex(index: number): void;
    retry(): void;
    clearCache(): void;
    setPlaybackSpeed(speed: number): void;
    setPlaybackPitch(pitch: number): void;
    setVolume(volume: number): void;
    setMediaItem(mediaItem: UnsafeObject): void;
    setMediaItems(mediaItems: ReadonlyArray<UnsafeObject>, startIndex: number): void;
    addMediaItem(mediaItem: UnsafeObject): void;
    addMediaItems(mediaItems: ReadonlyArray<UnsafeObject>): void;
    insertMediaItem(index: number, mediaItem: UnsafeObject): void;
    insertMediaItems(index: number, mediaItems: ReadonlyArray<UnsafeObject>): void;
    removeMediaItem(index: number): void;
    removeMediaItems(fromIndex: number, toIndex: number): void;
    clear(): void;
    replaceMediaItem(index: number, mediaItem: UnsafeObject): void;
    moveMediaItem(fromIndex: number, toIndex: number): void;
    updateMetadata(index: number, metadata: UnsafeObject): void;
    getPlaybackState(): string;
    isPlaying(): boolean;
    getProgress(): UnsafeObject;
    getPlaybackSpeed(): number;
    getVolume(): number;
    getActiveMediaItem(): UnsafeObject | null;
    getActiveMediaItemIndex(): number | null;
    getQueue(): ReadonlyArray<UnsafeObject>;
    getRepeatMode(): string;
    isShuffleEnabled(): boolean;
    setCommands(commands: UnsafeObject): void;
    setRepeatMode(mode: string): void;
    setShuffleEnabled(enabled: boolean): void;
    setBrowseTree(categories: ReadonlyArray<UnsafeObject>): void;
    getBrowseTreeInfo(): {
        isEmpty: boolean;
        revision: number;
    };
    updateProgressSyncHeaders(headers: UnsafeObject): void;
    preload(item: UnsafeObject, duration: number): void;
    cancelPreload(item: UnsafeObject): void;
    sleepAfterTime(seconds: number, fadeOutSeconds: number): void;
    sleepAfterMediaItemAtIndex(index: number): void;
    getSleepTimer(): UnsafeObject | null;
    cancelSleepTimer(): void;
    destroy(): void;
    addListener: (eventType: string) => void;
    removeListeners: (count: number) => void;
}
declare const _default: Spec;
export default _default;
//# sourceMappingURL=NativeTrackPlayer.d.ts.map