import type {MixerPreset, MixerScene, StoredMixerRecord} from './presets';
import {PRESET_SCHEMA, PRESET_VERSION, validateMixerRecord} from './presets';

export type TransferKind = 'preset' | 'scene';
export type TransferRecord = {schema: typeof PRESET_SCHEMA; version: typeof PRESET_VERSION; kind: TransferKind; record: MixerPreset | MixerScene};
function assertTransferRecord(record: unknown, kind: TransferKind): asserts record is MixerPreset | MixerScene { const validation = validateMixerRecord(record, kind); if (!validation.valid) throw new Error(`Invalid ${kind} record: ${validation.reason}`); }
export function exportMixerPreset(record: StoredMixerRecord, kind: TransferKind): string {
  assertTransferRecord(record, kind);
  return JSON.stringify({schema: PRESET_SCHEMA, version: PRESET_VERSION, kind, record: JSON.parse(JSON.stringify(record))} satisfies TransferRecord, null, 2);
}
export function importMixerPreset(raw: string): {kind: TransferKind; record: MixerPreset | MixerScene} {
  if (typeof raw !== 'string' || raw.length > 2_000_000) throw new Error('Invalid mixer transfer input');
  let parsed: unknown; try { parsed = JSON.parse(raw); } catch { throw new Error('Invalid mixer transfer JSON'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid mixer transfer');
  const value = parsed as Partial<TransferRecord>;
  if (value.schema !== PRESET_SCHEMA || value.version !== PRESET_VERSION || (value.kind !== 'preset' && value.kind !== 'scene')) throw new Error('Unsupported mixer schema');
  assertTransferRecord(value.record, value.kind);
  return {kind: value.kind, record: JSON.parse(JSON.stringify(value.record)) as MixerPreset | MixerScene};
}
