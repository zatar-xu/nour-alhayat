# Performance Report

## Baseline

No JUCE engine is present yet, so native DSP latency, CPU, underruns, and memory have not been measured. Existing playback remains the baseline and must be measured before Mixer Mode is enabled by default.

## Required measurements

- callback duration and worst-case duration;
- buffer underruns/overruns;
- startup-to-first-audio latency;
- CPU and memory per effect-chain size;
- APK size delta per ABI;
- battery impact over a 30-minute session.

Reports must include device model, OS, sample rate, buffer size, effect chain, build variant, and raw logs.
