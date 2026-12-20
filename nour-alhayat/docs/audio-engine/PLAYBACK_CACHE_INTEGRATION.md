# Playback/cache integration

## Implemented

- Audio and video playback share one position record per hymn ID.
- Position records are validated, clamped to the known duration, and written only after a meaningful two-second movement.
- In-memory state avoids reading AsyncStorage on every progress tick; writes for one hymn are serialized to avoid last-write races.
- Playback resumes from the same position when switching between video and audio/image mode.
- Local audio/video playback touches the corresponding manifest asset, so LRU eviction reflects real use.
- Lyrics remain read-through cached by `lyrics.ts` and continue to update the unified hymn manifest through `recordHymnLyrics`.
- Concurrent full-media downloads for the same hymn are deduplicated and share one promise.

## Boundaries

- Streaming URLs remain short-lived and are not treated as offline media. Offline playback requires the local audio/video file.
- Position is persisted per hymn, not per rendition or account. A different upload with the same video ID intentionally shares the position.
- The cache manifest still stores lyric metadata rather than the full lyric payload; the full payload remains in the lyrics AsyncStorage record.
- Eviction is performed when a manifest write records an asset; there is no OS background eviction worker yet.
- Progress and audio-device behavior still require Android/iOS device validation. No device test or APK/EAS build was run in this task.
