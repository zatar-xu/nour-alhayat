# Troubleshooting

- **No native module:** verify Codegen registration and that the EAS build includes the config plugin/native source.
- **Audio starts/stops repeatedly:** ensure only one session owner is active and that start is idempotent.
- **Mixer controls are visual only:** verify the parameter reaches the native graph and run a signal-response test.
- **Silent output:** check audio route, session state, source decoder, buffer format, and limiter bypass.
- **Android link failure:** inspect ABI and `libc++_shared.so` duplication before changing dependencies.
- **Slow build:** use a pinned JUCE checkout, build only release ABIs, and cache Gradle/CMake artifacts in CI.
