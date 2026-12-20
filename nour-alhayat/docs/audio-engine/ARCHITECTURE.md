# Audio Engine Architecture

## Decision

Use a shared C++ DSP core with a React Native Turbo Native Module bridge. Keep `@nour/rntp-player` as the default playback/background session. Enable a separate native PCM path only for Mixer Mode, where the source decoder feeds the DSP graph and native output. Do not claim that RNTP's encoded URL output can be processed by JUCE without a PCM tap or decoder.

## Target graph

```text
Source decoder / local file
  -> input buffer
  -> channel input gain/pan/phase
  -> parametric EQ
  -> dynamics (compressor/limiter/gate)
  -> insert rack
  -> sends/buses
  -> master EQ/dynamics/stereo
  -> safety limiter
  -> platform output
```

The graph is owned by the audio thread. JS only submits validated parameter snapshots and receives throttled meters. No JS callback, storage, network call, allocation, or logging is allowed in the real-time callback.

## Integration modes

- **Normal mode:** existing TrackPlayer/Media3/AVPlayer path; preserves queue, background controls, and offline playback.
- **Mixer mode:** native PCM source -> shared DSP -> AudioTrack/AVAudioEngine. The mode switch must stop/release one session before starting the other and restore the previous position.
- **Export mode:** offline file decoder -> same DSP graph -> encoded output; no UI-thread processing.
- **Web:** separate Web Audio adapter; JUCE native code is not used by the PWA.

## Phases

1. Pin JUCE and create an independently buildable `audio-core` library.
2. Implement and test one vertical slice: stereo input -> gain/pan -> 4-band parametric EQ -> limiter -> output.
3. Add Android Turbo Module/JNI and native output.
4. Add iOS Objective-C++/Turbo Module after an iOS prebuild project exists.
5. Add rack, buses, meters, presets, scenes, and automation incrementally.
6. Keep the existing player path as the regression baseline until Mixer Mode is stable.

## Current Android PCM boundary

```text
RNTP / Media3 ExoPlayer
  -> NourPcmBridgeAudioProcessor
  -> reflection-safe app JNI entry point
  -> NourPcmBridge.cpp
  -> JUCE MixerEngine (preallocated PCM buffer)
  -> same Media3 PCM buffer
  -> AudioSink / background playback output
```

The bridge accepts PCM16 only, validates channel count and block size, and uses
preallocated native buffers. Parameter updates are synchronized from the active
TurboModule session. The bridge is Android-specific; Web uses Web Audio and iOS
still requires Xcode/device validation.
