# Android native audio build

## Source of truth

- Android native entry point: `android/app/src/main/jni/CMakeLists.txt`.
- TurboModule implementation: `shared/NativeProfessionalAudio.cpp`.
- DSP core: `native/audio-core/`.
- JUCE is generated locally by `scripts/fetch-juce.sh`; it is not committed.
- JUCE version `8.0.8` is pinned with SHA-256
  `08abd711eb0345972974d589648f5c8829cb478bc513ddb34836664b0b36d152`.

## Native runtime and ABIs

`CMAKE_ANDROID_STL_TYPE` is explicitly set to `c++_shared`. This keeps one
shared libc++ runtime per ABI rather than mixing static and shared runtimes.
The supported ABI list is the comma-separated `reactNativeArchitectures` value
in `android/gradle.properties`:

```text
armeabi-v7a,arm64-v8a,x86,x86_64
```

Run the static guard before any local build:

```bash
bash scripts/fetch-juce.sh
bash scripts/verify-android-native.sh
npx expo config --json >/tmp/expo-config.json
```

The guard rejects duplicate ABI entries, unsupported ABI names, missing JUCE,
missing native source references, and more than one manually supplied
`libc++_shared.so` provider for an ABI. Generated Gradle merge directories are
not treated as source providers.

## Reproducible CI validation

`.github/workflows/android-native-validation.yml` is pull-request and manual
only. It installs from `package-lock.json`, fetches the pinned JUCE archive,
validates Expo configuration, checks ABI/runtime invariants, and runs
`git diff --check`. It intentionally does not produce an APK.

The existing `android-local.yml` remains a manual APK workflow. It now fetches
the same pinned JUCE source and runs the guard before invoking Gradle.

## Current verification boundary

This configuration review does not claim a successful Android Gradle build or
device test. APK, emulator, Bluetooth, audio-focus, ABI packaging, and
long-running playback verification remain separate release checks.
