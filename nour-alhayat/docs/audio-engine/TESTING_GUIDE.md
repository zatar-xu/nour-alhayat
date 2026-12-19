# Testing Guide

## DSP unit tests

Use deterministic sine, impulse, sweep, white-noise, and stereo signals. Assert finite output, channel count, gain response, EQ response, limiter ceiling, and parameter-boundary behavior.

## Integration tests

Verify normal TrackPlayer playback, Mixer Mode handoff, background controls, offline files, route changes, interruptions, navigation, persistence, and clean disposal.

## Release gates

Run TypeScript, Android debug/release builds, native unit tests, lint, and a real-device smoke test. Record commands and exit codes in the final report; never mark an unrun gate as passed.
