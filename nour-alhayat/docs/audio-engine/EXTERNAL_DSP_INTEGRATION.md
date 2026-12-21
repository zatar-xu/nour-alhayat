# External DSP provider integration

The realtime mixer has one owner for the audio graph: the JUCE native engine.
The providers below are registered in `native/audio-core/external-dsp-manifest.json`
and checked by `scripts/verify-external-dsp.sh` on GitHub Actions. This avoids
loading multiple competing playback engines into RNTP while keeping each
specialist library available behind an explicit adapter.

## Runtime tiers

| Provider | Intended adapter | Runtime tier |
|---|---|---|
| Signalsmith Stretch | time/pitch processing | realtime native |
| LSP DSP Units | true-peak, LUFS, dynamics | realtime native |
| DaisySP | modulation/filter utilities | realtime native |
| chowdsp_utils | delay, pitch and convolution helpers | realtime native |
| FFTConvolver | impulse-response convolution | realtime/offline |
| miniaudio | decoder/device fallback | native I/O adapter |
| RNNoise | speech denoising | realtime native |
| DeepFilterNet | speech restoration | worker/offline |
| Demucs | stem separation | worker/offline |
| ONNX Runtime | model execution for restoration | worker/offline |
| KFR | SIMD math/FFT | optional native acceleration |
| Faust | generated DSP modules | build-time generated modules |
| SoundTouch | tempo/pitch fallback | worker/offline |

DeepFilterNet, Demucs, ONNX Runtime and SoundTouch are intentionally not
executed from the realtime audio callback. Their models and processing cost are
worker-oriented; routing them into the callback would cause underruns. The
native callback remains allocation-free and is driven by the existing JUCE
graph.

## Verification

GitHub Actions resolves every provider URL and branch/ref before the native
build. The workflow runs on the hosted runner only; it does not install or
copy any dependency to a phone or emulator.
