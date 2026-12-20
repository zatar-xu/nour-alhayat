# Project audit — Nour Al-Hayat audio architecture

Date: 2026-12-20
Scope: current repository snapshot in `/tmp/nour-fix/nour-alhayat`

## Executive result

The repository now contains a JUCE-backed C++ DSP core, deterministic native
unit tests, and a React Native New Architecture TurboModule surface. The JUCE
source itself is fetched at build time by `scripts/fetch-juce.sh`; it is not
committed to the repository. The root repository workflow
`.github/workflows/juce-toolchain.yml` fetches the pinned JUCE source, builds the
core, and runs CTest successfully.

The implementation is a tested native vertical slice, not a complete
professional DAW. Android and iOS physical-device tests remain deferred. The
iOS provider is a scaffold and the Android native build configuration still
needs a platform build verification pass before the native module can be
called production-ready.

## 1. Stack discovered

- Package manager: npm (`package-lock.json` is present).
- UI: React 19.3.0, React Native 0.88.2, Expo `~58.1.4`, Expo Router `~58.1.1`.
- TypeScript: `~6.0.3`, path alias `@/*`.
- Playback owner: `@nour/rntp-player` for the application media session.
- Existing native audio packages: `react-native-audio-api`,
  `react-native-audio-effects`, and `rns-audiomix`.
- Native extension: React Native New Architecture C++ TurboModule spec in
  `specs/NativeProfessionalAudio.ts`.
- Native DSP: C++17 JUCE core in `native/audio-core`.
- Android: generated Gradle project with an external CMake native target.
- Web: Expo Metro static output/PWA configuration.
- State and persistence: React state/Zustand plus AsyncStorage and Expo
  document-directory media files.

## 2. Current JUCE/C++ implementation

`native/audio-core/CMakeLists.txt` builds `nour_audio_core` and two CTest
executables:

- `nour_audio_core_tests`
- `nour_offline_renderer_tests`

The core currently provides:

- input/output gain and equal-power pan;
- four configurable peak-EQ bands;
- compressor, limiter, optional noise gate, and optional expander;
- delay line;
- JUCE reverb and chorus;
- stereo width;
- an auxiliary send/return path;
- FFT spectrum and spectrogram buffers;
- RMS, sample peak, clipping, stereo correlation;
- K-weighted momentary loudness and gated integrated loudness;
- an interpolated true-peak safety estimate (`truePeakApprox`), explicitly not
  a standards-complete true-peak meter;
- offline WAV rendering through `OfflineRenderer`.

JUCE is pinned by `scripts/fetch-juce.sh` to version 8.0.8 with SHA-256
`08abd711eb0345972974d589648f5c8829cb478bc513ddb34836664b0b36d152`.

## 3. Native bridge and playback integration

The C++ TurboModule implementation is in `shared/NativeProfessionalAudio.cpp`
and is declared by `shared/NativeProfessionalAudio.h`. It exposes session
lifecycle, core parameters, EQ, dynamics, delay, width, reverb, chorus, bus
routing, meters, spectrum, mastering metrics, spectrogram, offline rendering,
and local-file realtime playback.

The realtime source is a local audio file wrapped by a JUCE `AudioSource`; the
source is routed through `MixerEngine::process` before the JUCE audio device
output. `services/mixer/professionalEngine.ts` is the JS session wrapper.

The mixer downloads a remote hymn to the Expo document-directory cache before
asking the native engine to start the local file. This is not a decoded-PCM
bridge from TrackPlayer. Bible, Agpeya, and ordinary TrackPlayer playback still
remain owned by the existing playback stack and are not automatically routed
through the JUCE graph.

## 4. Current mixer/UI integration

`app/(tabs)/mixer.tsx` currently contains the existing mixer surface plus:

- ProfessionalMixerSession creation and parameter application;
- live spectrum, spectrogram, and mastering-metric display;
- local-file JUCE realtime start/stop controls;
- routing controls for auxiliary send/return and stereo width;
- versioned preset save/share flow;
- a basic master automation lane with persisted automation and an `AUTO`
  toggle.

Presets, preset transfer validation, automation persistence/evaluation, and
routing-loop validation are implemented in `services/mixer`.

## 5. CI evidence

The root GitHub Actions workflow `JUCE native toolchain` completed successfully
for commit `89d2a7e` at:

- https://github.com/zatar-xu/nour-alhayat/actions/runs/50602561235

That workflow fetches JUCE, configures CMake/Ninja, builds the native core, and
runs CTest. The successful workflow is evidence for the C++ core tests only; it
is not evidence of an Android or iOS device build.

## 6. Existing strengths

- JUCE source acquisition is pinned and hash-checked.
- DSP code is separated from the React UI.
- Native tests are deterministic and run in CI.
- Offline WAV rendering has a dedicated test target.
- Realtime local-file playback passes through the JUCE processing graph.
- Preset transfer and routing validation have focused JS tests.
- Existing TrackPlayer background/offline playback remains the application
  fallback rather than being replaced by a second global playback session.

## 7. Current limitations and risks

1. There is no native decoded-PCM adapter from TrackPlayer, Bible playback, or
   Agpeya playback into JUCE.
2. The C++ engine implements a useful vertical slice, not all features listed
   in the original mixer brief. It does not currently include a full
   configurable parametric/graphic EQ studio, multiband dynamics, restoration
   suite, complete bus graph, automation editor, or full mastering workspace.
3. `truePeakApprox` is an interpolated estimate, not a claim of standards-grade
   true-peak compliance.
4. The Android CMake target references the fetched JUCE tree and must be built
   in the Android/NDK environment; this has not been validated on a physical
   device in the current state. The native Android configuration also needs a
   clean platform build check before release claims are made.
5. The iOS TurboModule provider exists as a scaffold, but the iOS project,
   JUCE target linkage, AVAudioSession integration, and background-audio
   validation are not complete.
6. Device route changes, interruptions, Bluetooth/USB output, latency,
   underruns, CPU, memory, and battery behavior have not been measured on real
   devices.
7. A remote hymn still has a network/cache cold start; the repository contains
   no verified guarantee that first audio and lyrics appear within two seconds.
8. Real-time effects are currently controlled through the native session API;
   some advanced UI controls described in the original brief do not yet have a
   corresponding DSP implementation.

## 8. Deferred validation

The following are intentionally deferred:

- Android physical-device smoke test;
- iOS physical-device smoke test;
- Android release APK validation after the latest native changes;
- iOS Xcode/Archive validation;
- Bluetooth, wired-headset, USB-interface, interruption, and route-change
  tests;
- long-running playback, underrun, thermal, battery, and memory tests.

## 9. Next engineering gates

1. Run a clean Android CMake/Gradle build with the pinned JUCE checkout and
   resolve any platform linkage issues.
2. Complete the iOS native target and AVAudioSession adapter.
3. Add a native decoded-source adapter only where the playback backend exposes
   decoded buffers; otherwise retain the local-file JUCE path and fallback.
4. Add measured device and release evidence before enabling JUCE as a default
   playback owner.
