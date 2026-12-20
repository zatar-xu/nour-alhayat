# Nour Audio Engine — Final Architecture Documentation

## Signal path

RNTP/Media3 decodes PCM → `NourPcmBridgeAudioProcessor` → JNI direct buffer →
`NourPcmBridge` → JUCE `MixerEngine` → Media3 output. The bridge uses a
preallocated JUCE engine and synchronizes parameters from the active mixer.

## Processing order

Input gain → gate/expander → compressor and multiband dynamics → 31-band EQ →
de-esser/dynamic EQ/transient shaping → restoration → hum fundamental and three
harmonics → voice/formant phase-vocoder → Wiener spectral restoration →
reverb/delay/modulation → routing buses and parallel mix → master automation →
limiter/output gain → meters.

## Restoration algorithms

- **De-click:** bounded single-sample discontinuity interpolation.
- **De-clip:** soft reconstruction using bounded `tanh` ceiling limiting.
- **Hum removal:** notch filters at the configured fundamental plus 2nd–4th
  harmonics, processed independently per channel.
- **Spectral noise reduction:** streaming STFT Wiener-style gain with a slowly
  tracked noise PSD and a bounded attenuation floor.
- **De-reverb:** streaming STFT late-tail PSD tracking and Wiener-style
  suppression. It is designed for realtime material and avoids non-causal
  blind inversion.

## Phase vocoder

`PhaseVocoderProcessor` uses a 2048-point Hann STFT, 4:1 overlap, phase
propagation between frames, spectral-bin interpolation, and conjugate symmetry
for real output. Formant movement remaps source bins while preserving temporal
rate. All arrays are fixed-size and initialized before playback.

## True peak

The meter uses JUCE `Oversampling<float>` with 8x FIR equiripple half-band
stages. The oversampler is initialized in `prepare()` and reset with the engine;
the callback only reads the preallocated upsampled block.

## Persistence and integration

Presets store the mixer state, EQ, dynamics, restoration, voice settings,
mastering settings, and routing snapshot. The native API is declared in
`specs/NativeProfessionalAudio.ts`, implemented by
`shared/NativeProfessionalAudio.cpp`, and exposed through
`ProfessionalMixerSession`.

## Verification

Run:

```bash
python3 scripts/verify-native-codegen-consistency.py
cmake -S native/audio-core -B build/audio-core -G Ninja -DNOUR_AUDIO_CORE_TESTS=ON
cmake --build build/audio-core --parallel 2
ctest --test-dir build/audio-core --output-on-failure
```

The GitHub JUCE workflow is the canonical native build in environments without
the Android/iOS native toolchains.
