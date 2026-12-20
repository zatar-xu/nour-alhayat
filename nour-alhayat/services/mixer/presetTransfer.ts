import type {MixerPreset, MixerScene} from './presets';

type TransferRecord = {schema: 'nour-mixer'; version: 1; kind: 'preset' | 'scene'; record: MixerPreset | MixerScene};

export function exportMixerPreset(record: MixerPreset | MixerScene, kind: 'preset' | 'scene'): string {
  const payload: TransferRecord = {schema: 'nour-mixer', version: 1, kind, record};
  return JSON.stringify(payload, null, 2);
}

export function importMixerPreset(raw: string): {kind: 'preset' | 'scene'; record: MixerPreset | MixerScene} {
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object') throw new Error('Invalid mixer transfer');
  const value = parsed as Partial<TransferRecord>;
  if (value.schema !== 'nour-mixer' || value.version !== 1 || (value.kind !== 'preset' && value.kind !== 'scene')) throw new Error('Unsupported mixer schema');
  if (!value.record || typeof value.record !== 'object') throw new Error('Missing mixer record');
  const record = value.record as MixerPreset;
  if (typeof record.id !== 'string' || typeof record.name !== 'string' || !record.state || !Array.isArray(record.state.channelVolumes)) throw new Error('Corrupted mixer record');
  return {kind: value.kind, record: value.record};
}
