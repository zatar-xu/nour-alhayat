import type { MixerState } from './engine';

const STORAGE_KEY = '@nour/mixer-state-v2';
const SCHEMA_VERSION = 2;

export type PersistedMixerState = {
  schemaVersion: number;
  savedAt: number;
  state: MixerState;
};

function isFiniteNumber(value: unknown): value is number { return typeof value === 'number' && Number.isFinite(value); }
function validArray(value: unknown, length: number, fallback: number[]): number[] {
  if (!Array.isArray(value) || value.length !== length || value.some((item) => !isFiniteNumber(item))) return [...fallback];
  return value as number[];
}

export function normalizeMixerState(value: unknown, fallback: MixerState): MixerState {
  if (!value || typeof value !== 'object') return { ...fallback, channelVolumes: [...fallback.channelVolumes], channelPans: [...fallback.channelPans], channelMutes: [...fallback.channelMutes], channelSolos: [...fallback.channelSolos] };
  const candidate = value as Partial<MixerState>;
  return {
    ...fallback,
    ...candidate,
    channelVolumes: validArray(candidate.channelVolumes, fallback.channelVolumes.length, fallback.channelVolumes).map((item) => Math.max(0, Math.min(1, item))),
    channelPans: validArray(candidate.channelPans, fallback.channelPans.length, fallback.channelPans).map((item) => Math.max(-1, Math.min(1, item))),
    channelMutes: Array.isArray(candidate.channelMutes) && candidate.channelMutes.length === fallback.channelMutes.length ? candidate.channelMutes.map(Boolean) : [...fallback.channelMutes],
    channelSolos: Array.isArray(candidate.channelSolos) && candidate.channelSolos.length === fallback.channelSolos.length ? candidate.channelSolos.map(Boolean) : [...fallback.channelSolos],
  };
}

export async function loadPersistedMixerState(fallback: MixerState): Promise<MixerState> {
  try {
    const { default: AsyncStorage } = await import('@react-native-async-storage/async-storage');
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedMixerState>;
    return normalizeMixerState(parsed.state, fallback);
  } catch {
    return fallback;
  }
}

export async function savePersistedMixerState(state: MixerState): Promise<void> {
  const { default: AsyncStorage } = await import('@react-native-async-storage/async-storage');
  const record: PersistedMixerState = { schemaVersion: SCHEMA_VERSION, savedAt: Date.now(), state };
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(record));
}

export async function resetPersistedMixerState(): Promise<void> {
  const { default: AsyncStorage } = await import('@react-native-async-storage/async-storage');
  await AsyncStorage.removeItem(STORAGE_KEY);
}
