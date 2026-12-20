# Architecture Decisions

## ADR-001: Extend the existing Node backend

The repository already has a functioning Express backend for hymn media and
lyrics. A second backend would duplicate authentication, caching, and deployment
logic. HymnSearch therefore uses an internal modular engine and `/api/v1` routes.

## ADR-002: Provider registry instead of provider conditionals

Providers implement `search()` and optional `health()` methods and are registered
independently. A failed provider is isolated with `Promise.allSettled` and does
not prevent other providers from returning results.

## ADR-003: Preserve provenance

Every result contains a stable id, provider, source URL, attribution, language,
and synchronization state. Searchability, retrieval, caching, and redistribution
are intentionally separate policy decisions.

## ADR-004: Credentials are optional

The local cache provider works without keys. Brave Search is disabled unless
`BRAVE_SEARCH_API_KEY` is explicitly configured; no fabricated provider response
is returned when the key is absent.
