# Subagent 1 — Repository and compatibility auditor

## Mission

Audit the existing Expo application without changing application code.

## Scope

- `package.json`, `app.json`, `android/`
- `index.js`, `app/`, `services/`, `plugins/`
- audio dependencies, storage, navigation, lifecycle and build scripts

## Deliverable

Return an evidence-based architecture map, exact dependency versions, native
integration risks, and a recommended migration seam for a JUCE DSP core.

## Restrictions

Read-only. Do not change code, dependencies or generated native files.
