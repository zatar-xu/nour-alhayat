# Mixer architecture map

## Current verified stack

- `@nour/rntp-player`: application playback, queue, background session and transport controls.
- `react-native-audio-effects`: native file-based A/B deck processing and playback.
- `react-native-audio-api`: microphone graph, filters, analyser and recorder.
- `rns-audiomix`: offline export of two local audio files.
- `AsyncStorage`: local versioned mixer configuration.

## Signal paths

The application playback path remains owned by `@nour/rntp-player`; it is not duplicated.
The A/B remix path is `AudioEngine.loadFile -> per-deck effects -> equal-power crossfader -> output`.
The live input path is `AudioRecorder -> gain/pan -> EQ -> delay/echo -> analyser -> output`.
Offline export uses the same selected local A/B files and applies the crossfader gains.

## Implementation boundary

The installed native packages expose file/deck effects and a microphone WebAudio-style
graph, but do not expose a cross-platform insert bus around an already-playing
`@nour/rntp-player` stream. The mixer therefore controls the real A/B deck path and the
real microphone graph today; it does not claim to post-process the global Bible or
Agpeya player stream. That integration requires a native audio sink/source adapter,
not a UI-only change.

## Persistence contract

Mixer state is stored under `@nour/mixer-state-v2`, validated on load, clamped to
safe ranges, and falls back to the engine defaults if corrupted. High-frequency
meter values are never persisted.
