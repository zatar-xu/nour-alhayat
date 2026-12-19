# Mixer API Contract

The public JS API should remain a small control surface. Audio buffers stay native.

```ts
type MixerMode = 'normal' | 'mixer' | 'export';
type MixerParameters = {
  inputGainDb: number;
  outputGainDb: number;
  pan: number;
  bypass: boolean;
  eq: Array<{ type: string; frequencyHz: number; gainDb: number; q: number; enabled: boolean }>;
  limiter: { ceilingDb: number; releaseMs: number; enabled: boolean };
};
```

Required operations: create/dispose session, start/stop mixer mode, set a validated parameter snapshot, get throttled meters, load/save versioned preset, and recover from route interruption. Unknown fields and invalid numeric values are rejected rather than silently applied.
