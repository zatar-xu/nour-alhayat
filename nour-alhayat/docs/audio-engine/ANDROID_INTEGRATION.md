# Android Integration Plan

## Native boundary

Use React Native's pure C++ TurboModule pattern for the shared control API. Android-specific code owns AudioTrack/Oboe lifecycle, audio focus, route changes, and foreground playback integration. The C++ DSP graph owns only buffers and processing state.

## Required components

- Codegen spec prefixed `Native...`.
- Shared C++ engine and parameter validation.
- JNI/CMake registration in the existing app target.
- One native audio session coordinator; no competing TrackPlayer session while Mixer Mode is active.
- ABI filters matching the app's release policy.
- Config-plugin or reproducible native source changes for EAS.

## Gates

1. DSP unit tests pass without Android.
2. Android debug build links one `libc++_shared` and loads the module.
3. 10-minute playback has no underrun or repeated start/stop loop.
4. Background/notification controls remain valid in Normal mode.
5. Mixer Mode can be disabled and returns to TrackPlayer cleanly.
