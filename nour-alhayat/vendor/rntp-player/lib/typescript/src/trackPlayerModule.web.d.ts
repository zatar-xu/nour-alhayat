/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */
import { WebTrackPlayer } from './web/WebTrackPlayer';
import type { Spec } from './NativeTrackPlayer';
export declare const TrackPlayer: Spec & {
    eventBus: WebTrackPlayer["eventBus"];
};
export declare const emitter: import("./web/EventBus").EventBus;
//# sourceMappingURL=trackPlayerModule.web.d.ts.map