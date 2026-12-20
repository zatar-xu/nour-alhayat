# Performance report

Date: 2026-12-20
Status: implementation inventory and measurement plan. No real-device
performance numbers are claimed.

## Verified build evidence

The portable JUCE C++ core was built and tested by GitHub Actions in the
successful `JUCE native toolchain` run:

- https://github.com/zatar-xu/nour-alhayat/actions/runs/50602561235

This validates compilation and deterministic C++ test execution. It does not
measure audio callback timing on Android/iOS and does not establish release
performance.

## Current performance-relevant design

- JUCE processing is kept in the native C++ core rather than moving audio
  buffers through the JavaScript bridge.
- The realtime local-file path uses a JUCE `AudioSource` and processes blocks
  through `MixerEngine::process`.
- Preset, routing, and automation persistence are outside the audio callback.
- Remote hymn playback first downloads to the Expo document-directory cache;
  cold-start network time is therefore separate from native DSP time.
- The normal application playback path remains TrackPlayer and is not yet
  measured as a JUCE-processed decoded stream.

## Measurements not yet available

No verified values exist yet for:

- callback duration or worst-case callback duration;
- buffer underruns/overruns or glitch count;
- startup-to-first-audio latency;
- CPU usage by effect-chain size;
- memory usage and leak behavior;
- Android APK size delta per ABI;
- iOS/Android battery or thermal impact;
- route-change and interruption recovery time;
- Bluetooth, wired, or USB output latency;
- cold-cache hymn startup and lyrics latency;
- long-running playback stability.

Android and iOS physical-device tests are deferred, so these values must not be
inferred from the GitHub C++ test run.

## Required measurement record

Each future result must record:

- device model and OS version;
- app/build variant and commit SHA;
- CPU architecture and ABI;
- sample rate and audio buffer size;
- effect-chain configuration;
- input/source type and file format;
- test duration;
- raw logs and underrun counters;
- median, p95, and worst-case callback duration;
- CPU, memory, battery, and thermal observations;
- startup-to-first-audio timing for both warm and cold cache.

## Acceptance thresholds to define before release

The project has not yet established device-specific release thresholds. Before
calling the native mixer production-ready, define and measure thresholds for
callback headroom, zero audible underruns in the smoke test, bounded memory,
route recovery, and acceptable cold-start behavior. A sub-two-second first
playback target remains a product goal, not a verified performance result.
