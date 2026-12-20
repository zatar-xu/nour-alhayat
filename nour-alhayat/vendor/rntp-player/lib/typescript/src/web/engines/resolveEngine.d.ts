/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */
import { type AudioEngine, type EngineCallbacks, type EngineProvider, type ResolvedMediaItem } from './AudioEngine';
export type StreamKind = 'hls' | 'dash' | null;
export declare function sniffStreamKind(item: Pick<ResolvedMediaItem, 'url' | 'mimeType'>): StreamKind;
/**
 * One engine instance per kind, lazily constructed. HLS prefers the native
 * element where supported (Safari), matching AVFoundation behavior on iOS.
 *
 * Each cached engine captures the `callbacks` from its first `engineFor` call
 * and reuses them; subsequent calls ignore the passed `callbacks`. This is safe
 * because a single {@link WebTrackPlayer} owns one provider and always passes
 * the same stable callbacks object — do not share one provider across players.
 */
export declare class DefaultEngineProvider implements EngineProvider {
    private html;
    private shaka;
    engineFor(item: ResolvedMediaItem, callbacks: EngineCallbacks): AudioEngine;
    destroy(): void;
}
//# sourceMappingURL=resolveEngine.d.ts.map