# HymnSearch Initial Acceptance Report

## Status: PARTIAL

## HymnSearch completion wave

Implemented and locally verified: keyless LRCLIB and lyrics.ovh adapters, a
keyless DuckDuckGo HTML fallback, configurable Coptic source adapters with URL
allowlisting, LRC/ELRC/TTML parsing, word timestamp normalization, durable
JSON search indexing, bounded background indexing jobs, the React Native API
client with fallback to the existing YouTube client, API E2E contract tests,
provider fixtures, and SSRF boundary tests. These are covered by
`backend/hymnsearch.integration.test.js` and `backend/hymnsearch.e2e.test.js`.

The Coptic adapter is deliberately configuration-driven (`HYMNSEARCH_COPTIC_SOURCES`):
its parser contract is present, but an individual source must be configured and
its HTML/API contract supplied before it can return source-specific records.
The JSON index is a dependency-free durable index, not a relational database.

### Verified

- Existing backend starts successfully.
- Existing media and lyrics routes remain present.
- `/api/v1/search` returns normalized, ranked, deduplicated results.
- Arabic/Coptic/English normalization and query expansion tests pass.
- Provider failure isolation is implemented.
- Cache provider and optional Brave provider expose health state.
- Source URL, provider identity, language, and synchronization state are
  preserved in result objects.

### Not yet verified

- A source-specific Coptic provider is not enabled without verified current
  behavior and access policy.
- Brave Search requires `BRAVE_SEARCH_API_KEY`.
- Mobile search UI has not yet been switched to the new endpoint.
- Database-backed indexing and background jobs are not required by the current
  cache-backed deployment and remain future work.

### Commands

```bash
node backend/hymnsearch.test.js
node backend/lyricsRuntime.test.js
node --check backend/index.js
```
