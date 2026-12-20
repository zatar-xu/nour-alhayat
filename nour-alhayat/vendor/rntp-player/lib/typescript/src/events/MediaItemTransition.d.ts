/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */
import type { MediaItem } from '../interfaces/MediaItem';
/**
 * Why the active media item transitioned, including loops of the same item.
 * @since 5.12.0
 */
export type MediaItemTransitionReason = 
/** Playback reached the next item, including a repeat-queue wrap. */
'auto'
/** Navigation selected an item, such as next, previous, or skipTo. */
 | 'seek'
/** The current item looped in repeat-one mode. */
 | 'repeat'
/** A queue edit changed the current item, including clearing the queue. */
 | 'playlistChanged';
export interface MediaItemTransitionEvent {
    item: MediaItem | null;
    index: number;
    /**
     * Cause of the transition. Repeat-one loops keep the same item and index.
     * @since 5.12.0
     */
    reason: MediaItemTransitionReason;
}
//# sourceMappingURL=MediaItemTransition.d.ts.map