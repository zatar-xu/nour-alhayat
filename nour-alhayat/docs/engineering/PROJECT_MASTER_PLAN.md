# HymnSearch Engine — Master Plan

## Current integration boundary

The existing Node/Express hymn backend remains the source of truth for media
resolution and caption/transcription endpoints. HymnSearch is added as a
versioned service boundary under `/api/v1`, without replacing the existing
playback APIs.

## Implemented first slice

- Multilingual Unicode normalization and language detection.
- Arabic diacritic/tatweel/alef normalization.
- Coptic/Greek Unicode normalization.
- Query expansion for Arabic, Coptic, and English hymn searches.
- Provider registry with independent provider health.
- Disk-cache lyrics provider.
- Optional Brave Search provider, enabled only with a supplied key.
- Result deduplication and confidence ranking.
- `/api/v1/search`, `/ready`, and `/api/v1/providers/health`.

## Next integration slices

1. Add verified source-specific providers one at a time with fixtures.
2. Add provider policy/rights metadata to every result.
3. Add LRC/TTML/ELRC parsers to the normalized result model.
4. Add SQLite/PostgreSQL persistence only when deployment requires durable
   indexed search beyond the existing Railway volume cache.
5. Connect the existing React Native search screen to `/api/v1/search`.

Unverified sources are not enabled as production providers. No provider is
claimed operational without a deterministic fixture and a live integration
check.
