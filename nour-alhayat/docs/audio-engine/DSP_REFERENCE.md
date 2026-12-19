# DSP Reference

## First vertical slice

- Gain: linear gain derived from dB with finite-value validation.
- Pan: equal-power stereo pan, bounded to [-1, 1].
- Parametric EQ: biquad bell/shelf/cut filters with coefficient recalculation outside the audio callback and smoothed parameter transitions.
- Limiter: bounded ceiling and release with no output above the configured ceiling for the supported sample format.

## Later modules

Compressor, gate, expander, delay, chorus, reverb, stereo tools, analyzer, and loudness meters are separate processors with explicit ownership and tests. A UI control is not considered implemented until it changes the native signal and has a test signal proving the change.

## Real-time rules

No allocation, locks, file I/O, network I/O, JS calls, or unbounded containers in the callback. Parameters cross through an atomic/snapshot mechanism. Meter data is copied to a bounded non-real-time queue and throttled for UI.
