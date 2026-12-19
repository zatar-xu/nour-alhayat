# Build Guide

## Required inputs before native implementation

- Pin a JUCE release and record its commit/hash in `LICENSE_REPORT.md`.
- Install Android SDK, NDK, CMake, Ninja, and Java matching the Expo/RN toolchain.
- Generate iOS sources with `npx expo prebuild` on macOS/Xcode; this Linux workspace cannot verify an iOS build.
- Decide whether JUCE is available under an acceptable licence for distribution.

## Android target

The eventual Android module should use the existing Gradle project and an app CMake target. The shared C++ source must be compiled per ABI and must not add a second JUCE application/activity. Keep Projucer standalone only for DSP experiments.

Expected verification commands after the module exists:

```bash
npx expo config --json
cd android && ./gradlew :app:assembleDebug
cd .. && npx tsc --noEmit
```

## iOS target

Use a generated Expo iOS project, a stable config plugin, Objective-C++/TurboModule registration, and `xcodebuild` on macOS. Do not edit generated iOS files without a config-plugin source of truth.

## Current verification

This workspace has no `cmake`, JUCE source, or iOS project. An Android JUCE build cannot be truthfully run until those inputs exist.
