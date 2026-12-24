# Professional mixer runtime

## Signal paths

### Android

`RNTP/Media3 -> NourPcmBridgeAudioProcessor -> shared MixerEngine -> output` is
one playback path. The processor accepts PCM16 and float PCM and forwards the
same block to the native engine; it does not start a second player. The JUCE
session owns the DSP graph, routing graph, automation lanes, meters, and
mastering calculations.

### Web

The browser implementation uses one `AudioContext`. The active RNTP
`HTMLAudioElement` is published as `window.__NOUR_ACTIVE_MEDIA_ELEMENT` by the
vendored web engine and is attached to `ProfessionalMixerSession`. The graph is
`media -> input -> subgroup -> 31-band EQ -> compressor -> master -> analyser ->
destination`, with a real FX send/return delay branch. Web analyser methods read
actual `AnalyserNode` buffers. Unsupported loudness values are returned as
`null`; they are never fabricated.

## Automation

Native automation is applied from the audio processing block, not from a React
interval. Web automation uses `AudioParam.setValueAtTime` on the same graph.

## Routing

The native graph supports input, subgroup, FX bus, return and master edges and
rejects invalid graph edits in the native runtime. The web fallback has one
subgroup and one FX send/return, matching the available Web Audio graph.

## Platform boundary

Android Media3 PCM processing is validated in CI. iOS prebuild materializes the
JUCE/TurboModule sources and configures `AVAudioSession` with background audio
mode. iOS device execution remains a device-level verification item; this
repository does not claim a simulator or static prebuild is equivalent to a
real audio-route test.

## Measurements

Native `getPerformanceMetrics()` reports process time, block budget, underruns,
and estimated memory from the runtime. Web reports only metrics available from
its graph and returns `null` for unsupported LUFS/LRA values. Performance
measurements must be collected on the target hardware; CI compile checks are
not hardware measurements.
