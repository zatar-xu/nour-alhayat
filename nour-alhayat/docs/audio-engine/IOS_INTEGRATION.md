# iOS Integration Plan

The repository has no `ios/` directory. iOS implementation starts only after Expo prebuild is reproducible.

Use a shared C++ DSP target plus an Objective-C++/TurboModule adapter. Configure one AVAudioSession owner, preserve the existing background audio category, and handle route/interruption changes on the platform thread before resuming the real-time graph.

Verification requires macOS/Xcode and must include device audio-route changes, background playback, interruption recovery, and release archive signing.
