/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */
import type { MediaItem } from '../interfaces';
/**
 * Active media item; refreshes on {@link Event.MediaItemTransition} and
 * {@link Event.MediaMetadataChanged} (after native merges stream metadata).
 */
export declare function useActiveMediaItem(): MediaItem | null;
//# sourceMappingURL=useActiveMediaItem.d.ts.map