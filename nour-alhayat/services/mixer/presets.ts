import type {MixerState} from './engine';

export const PRESET_SCHEMA = 'nour-mixer';
export const PRESET_VERSION = 1 as const;
const PRESET_KEY = '@nour/mixer-presets-v1';
const SCENE_KEY = '@nour/mixer-scenes-v1';
const MAX_RECORDS = 500;
const CHANNEL_LIMIT = 64;

/** Factory starting points persisted as real mixer records on first launch. */
export const FACTORY_PRESETS: ReadonlyArray<Pick<MixerPreset, 'id' | 'name' | 'state'>> = [
  {id: 'factory-natural-voice', name: 'Natural Voice', state: {channelVolumes: [0.8, 0.8, 0.8, 0.8, 0.8, 0.8], channelMutes: [false, false, false, false, false, false], channelSolos: [false, false, false, false, false, false], channelPans: [0, 0, 0, 0, 0, 0], master: 0.82, echo: 0.05, delay: 0.08, bass: 0, mid: 1, treble: 1, zone1: 0.8, zone2: 0.8, micPriority: true}},
  {id: 'factory-spoken-bible', name: 'Spoken Bible', state: {channelVolumes: [0.82, 0.82, 0.82, 0.82, 0.82, 0.82], channelMutes: [false, false, false, false, false, false], channelSolos: [false, false, false, false, false, false], channelPans: [0, 0, 0, 0, 0, 0], master: 0.85, echo: 0, delay: 0, bass: -1, mid: 3, treble: 2, zone1: 0.8, zone2: 0.8, micPriority: true}},
  {id: 'factory-hymn-listening', name: 'Hymn Listening', state: {channelVolumes: [0.8, 0.8, 0.8, 0.8, 0.8, 0.8], channelMutes: [false, false, false, false, false, false], channelSolos: [false, false, false, false, false, false], channelPans: [0, 0, 0, 0, 0, 0], master: 0.8, echo: 0.16, delay: 0.22, bass: 2, mid: 0, treble: 2, zone1: 0.8, zone2: 0.8, micPriority: true}},
  {id: 'factory-night-listening', name: 'Night Listening', state: {channelVolumes: [0.55, 0.55, 0.55, 0.55, 0.55, 0.55], channelMutes: [false, false, false, false, false, false], channelSolos: [false, false, false, false, false, false], channelPans: [0, 0, 0, 0, 0, 0], master: 0.55, echo: 0, delay: 0, bass: -2, mid: 1, treble: -3, zone1: 0.55, zone2: 0.55, micPriority: true}},
];

export type MixerPreset = {id: string; name: string; version: number; updatedAt: number; state: MixerState; dsp?: Record<string, unknown>; routing?: Record<string, unknown>};
export type MixerScene = MixerPreset & {category?: string};
export type StoredMixerRecord = MixerPreset | MixerScene;
type ValidationResult = {valid: true} | {valid: false; reason: string};

const STATE_KEYS = new Set(['channelVolumes', 'channelMutes', 'channelSolos', 'channelPans', 'master', 'echo', 'delay', 'bass', 'mid', 'treble', 'zone1', 'zone2', 'micPriority']);
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
function finiteInRange(value: unknown, min: number, max: number): boolean { return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max; }
function validArray<T>(value: unknown, predicate: (item: unknown) => item is T, length: number): value is T[] { return Array.isArray(value) && value.length === length && value.every(predicate); }
function isBoolean(value: unknown): value is boolean { return typeof value === 'boolean'; }

export function validateMixerState(value: unknown): ValidationResult {
  if (!isPlainObject(value)) return {valid: false, reason: 'state must be an object'};
  if (Object.keys(value).some((key) => !STATE_KEYS.has(key))) return {valid: false, reason: 'state contains an unknown field'};
  const channelCount = Array.isArray(value.channelVolumes) ? value.channelVolumes.length : 0;
  if (channelCount < 1 || channelCount > CHANNEL_LIMIT) return {valid: false, reason: 'invalid channel count'};
  if (!validArray(value.channelVolumes, (item): item is number => finiteInRange(item, 0, 1), channelCount)) return {valid: false, reason: 'invalid channel volumes'};
  if (!validArray(value.channelMutes, isBoolean, channelCount)) return {valid: false, reason: 'invalid channel mutes'};
  if (!validArray(value.channelSolos, isBoolean, channelCount)) return {valid: false, reason: 'invalid channel solos'};
  if (!validArray(value.channelPans, (item): item is number => finiteInRange(item, -1, 1), channelCount)) return {valid: false, reason: 'invalid channel pans'};
  const ranges: Array<[string, number, number]> = [['master', 0, 1], ['echo', 0, 1], ['delay', 0, 2], ['bass', -24, 24], ['mid', -24, 24], ['treble', -24, 24], ['zone1', 0, 1], ['zone2', 0, 1]];
  for (const [key, min, max] of ranges) if (!finiteInRange(value[key], min, max)) return {valid: false, reason: `invalid ${key}`};
  if (!isBoolean(value.micPriority)) return {valid: false, reason: 'invalid micPriority'};
  return {valid: true};
}

export function validateMixerRecord(value: unknown, kind?: 'preset' | 'scene'): ValidationResult {
  if (!isPlainObject(value)) return {valid: false, reason: 'record must be an object'};
  const allowed = new Set(['id', 'name', 'version', 'updatedAt', 'state', 'dsp', 'routing', ...(kind === 'scene' ? ['category'] : [])]);
  if (Object.keys(value).some((key) => !allowed.has(key))) return {valid: false, reason: 'record contains an unknown field'};
  if (typeof value.id !== 'string' || !/^[a-zA-Z0-9._:-]{1,120}$/.test(value.id)) return {valid: false, reason: 'invalid record id'};
  if (typeof value.name !== 'string' || value.name.trim().length < 1 || value.name.length > 160) return {valid: false, reason: 'invalid record name'};
  if (value.version !== PRESET_VERSION) return {valid: false, reason: 'unsupported record version'};
  if (typeof value.updatedAt !== 'number' || !Number.isSafeInteger(value.updatedAt) || value.updatedAt < 0) return {valid: false, reason: 'invalid updatedAt'};
  const stateResult = validateMixerState(value.state);
  if (!stateResult.valid) return stateResult;
  if (value.dsp !== undefined && !isPlainObject(value.dsp)) return {valid: false, reason: 'invalid dsp snapshot'};
  if (value.routing !== undefined && !isPlainObject(value.routing)) return {valid: false, reason: 'invalid routing snapshot'};
  if (kind === 'scene' && value.category !== undefined && (typeof value.category !== 'string' || value.category.length > 80)) return {valid: false, reason: 'invalid scene category'};
  return {valid: true};
}
export function isMixerRecord(value: unknown, kind: 'preset' | 'scene'): value is StoredMixerRecord { return validateMixerRecord(value, kind).valid; }
function cloneState(state: MixerState): MixerState { return {...state, channelVolumes: [...state.channelVolumes], channelPans: [...state.channelPans], channelMutes: [...state.channelMutes], channelSolos: [...state.channelSolos]}; }
function cloneRecord<T extends StoredMixerRecord>(record: T): T { return {...record, state: cloneState(record.state), dsp: record.dsp ? {...record.dsp} : undefined, routing: record.routing ? {...record.routing} : undefined} as T; }

async function read<T extends StoredMixerRecord>(key: string, kind: 'preset' | 'scene'): Promise<T[]> {
  try {
    const { default: AsyncStorage } = await import('@react-native-async-storage/async-storage');
    const raw = await AsyncStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is T => isMixerRecord(item, kind)).slice(-MAX_RECORDS).map(cloneRecord);
  } catch { return []; }
}
async function write<T extends StoredMixerRecord>(key: string, kind: 'preset' | 'scene', records: T[]): Promise<void> {
  const { default: AsyncStorage } = await import('@react-native-async-storage/async-storage');
  await AsyncStorage.setItem(key, JSON.stringify(records.filter((item) => isMixerRecord(item, kind)).slice(-MAX_RECORDS)));
}

export async function listMixerPresets(): Promise<MixerPreset[]> { return read<MixerPreset>(PRESET_KEY, 'preset'); }
export function getFactoryPresets(): MixerPreset[] {
  return FACTORY_PRESETS.map((preset) => ({...preset, version: PRESET_VERSION, updatedAt: 0, state: cloneState(preset.state)}));
}
export async function ensureFactoryPresets(): Promise<MixerPreset[]> {
  const existing = await listMixerPresets();
  const byId = new Map(existing.map((preset) => [preset.id, preset]));
  for (const preset of getFactoryPresets()) if (!byId.has(preset.id)) byId.set(preset.id, preset);
  const merged = [...byId.values()];
  await write(PRESET_KEY, 'preset', merged);
  return merged.map(cloneRecord);
}
export async function saveMixerPreset(name: string, state: MixerState, id = `preset-${Date.now()}`, snapshots: Pick<MixerPreset, 'dsp' | 'routing'> = {}): Promise<MixerPreset> {
  const record: MixerPreset = {id, name: name.trim() || 'Custom', version: PRESET_VERSION, updatedAt: Date.now(), state: cloneState(state), ...snapshots};
  const validation = validateMixerRecord(record, 'preset');
  if (!validation.valid) throw new Error(`Invalid mixer preset: ${validation.reason}`);
  const records = (await listMixerPresets()).filter((item) => item.id !== id); records.push(record);
  await write(PRESET_KEY, 'preset', records); return cloneRecord(record);
}
export async function restoreMixerPreset(record: MixerPreset): Promise<MixerPreset> { const validation = validateMixerRecord(record, 'preset'); if (!validation.valid) throw new Error(`Invalid mixer preset: ${validation.reason}`); return saveMixerPreset(record.name, record.state, record.id, record); }
export async function deleteMixerPreset(id: string): Promise<void> { await write(PRESET_KEY, 'preset', (await listMixerPresets()).filter((item) => item.id !== id)); }

export async function listMixerScenes(): Promise<MixerScene[]> { return read<MixerScene>(SCENE_KEY, 'scene'); }
export async function saveMixerScene(name: string, state: MixerState, category = 'Custom', id = `scene-${Date.now()}`, snapshots: Pick<MixerPreset, 'dsp' | 'routing'> = {}): Promise<MixerScene> {
  const record: MixerScene = {id, name: name.trim() || 'Scene', category: category.trim() || 'Custom', version: PRESET_VERSION, updatedAt: Date.now(), state: cloneState(state), ...snapshots};
  const validation = validateMixerRecord(record, 'scene');
  if (!validation.valid) throw new Error(`Invalid mixer scene: ${validation.reason}`);
  const records = (await listMixerScenes()).filter((item) => item.id !== id); records.push(record);
  await write(SCENE_KEY, 'scene', records); return cloneRecord(record);
}
export async function restoreMixerScene(record: MixerScene): Promise<MixerScene> { const validation = validateMixerRecord(record, 'scene'); if (!validation.valid) throw new Error(`Invalid mixer scene: ${validation.reason}`); return saveMixerScene(record.name, record.state, record.category, record.id, record); }
export async function deleteMixerScene(id: string): Promise<void> { await write(SCENE_KEY, 'scene', (await listMixerScenes()).filter((item) => item.id !== id)); }
