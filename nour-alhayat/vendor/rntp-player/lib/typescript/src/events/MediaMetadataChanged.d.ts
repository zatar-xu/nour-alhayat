/**
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */
/**
 * Effective metadata for the active item ({@link getActiveMediaItem}, Now Playing).
 * Use {@link MetadataReceivedEvent} for raw per-frame stream metadata instead.
 *
 * @since 5.1.0
 */
export interface MediaMetadataChangedEvent {
    title?: string;
    artist?: string;
    albumTitle?: string;
    artworkUrl?: string;
    genre?: string;
}
//# sourceMappingURL=MediaMetadataChanged.d.ts.map