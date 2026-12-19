import AsyncStorage from '@react-native-async-storage/async-storage';
import type {MixerState} from './engine';

const PRESET_KEY = '@nour/mixer-presets-v1';
const SCENE_KEY = '@nour/mixer-scenes-v1';
const VERSION = 1;

export type MixerPreset = {id: string; name: string; version: number; updatedAt: number; state: MixerState};
export type MixerScene = MixerPreset & {category?: string};

function cloneState(state: MixerState): MixerState {
  return {...state, channelVolumes: [...state.channelVolumes], channelPans: [...state.channelPans], channelMutes: [...state.channelMutes], channelSolos: [...state.channelSolos]};
}

async function read<T>(key: string): Promise<T[]> {
  try {
    const raw = await AsyncStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed as T[] : [];
  } catch { return []; }
}

async function write<T>(key: string, records: T[]): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(records));
}

export async function listMixerPresets(): Promise<MixerPreset[]> { return read<MixerPreset>(PRESET_KEY); }
export async function saveMixerPreset(name: string, state: MixerState, id = `preset-${Date.now()}`): Promise<MixerPreset> {
  const record: MixerPreset = {id, name: name.trim() || 'Custom', version: VERSION, updatedAt: Date.now(), state: cloneState(state)};
  const records = (await listMixerPresets()).filter((item) => item.id !== id);
  records.push(record);
  await write(PRESET_KEY, records);
  return record;
}
export async function deleteMixerPreset(id: string): Promise<void> { await write(PRESET_KEY, (await listMixerPresets()).filter((item) => item.id !== id)); }

export async function listMixerScenes(): Promise<MixerScene[]> { return read<MixerScene>(SCENE_KEY); }
export async function saveMixerScene(name: string, state: MixerState, category = 'Custom', id = `scene-${Date.now()}`): Promise<MixerScene> {
  const record: MixerScene = {id, name: name.trim() || 'Scene', category, version: VERSION, updatedAt: Date.now(), state: cloneState(state)};
  const records = (await listMixerScenes()).filter((item) => item.id !== id);
  records.push(record);
  await write(SCENE_KEY, records);
  return record;
}
export async function deleteMixerScene(id: string): Promise<void> { await write(SCENE_KEY, (await listMixerScenes()).filter((item) => item.id !== id)); }
