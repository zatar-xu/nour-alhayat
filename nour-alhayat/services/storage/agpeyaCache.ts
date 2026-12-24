import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AgpeyaHourContent, AgpeyaHourId } from '@/types/agpeya';

const AGPEYA_DIR = `${FileSystem.documentDirectory ?? ''}agpeya-ar-v2/`;
const WEB_KEY = '@nour/web/agpeya:';

async function ensureDir(): Promise<void> {
  if (!FileSystem.documentDirectory) throw new Error('مساحة تخزين التطبيق غير متاحة');
  const info = await FileSystem.getInfoAsync(AGPEYA_DIR);
  if (!info.exists) await FileSystem.makeDirectoryAsync(AGPEYA_DIR, { intermediates: true });
}

export async function saveHour(hourId: AgpeyaHourId, data: AgpeyaHourContent): Promise<void> {
  if (process.env.EXPO_OS === 'web') { await AsyncStorage.setItem(`${WEB_KEY}${hourId}`, JSON.stringify(data)); return; }
  await ensureDir();
  await FileSystem.writeAsStringAsync(`${AGPEYA_DIR}${hourId}.json`, JSON.stringify(data), { encoding: FileSystem.EncodingType.UTF8 });
}

export async function loadHour(hourId: AgpeyaHourId): Promise<AgpeyaHourContent | null> {
  if (process.env.EXPO_OS === 'web') {
    try { const value = JSON.parse(await AsyncStorage.getItem(`${WEB_KEY}${hourId}`) ?? 'null'); return isValidHourContent(value, hourId) ? value : null; } catch { return null; }
  }
  if (!FileSystem.documentDirectory) return null;
  const path = `${AGPEYA_DIR}${hourId}.json`;
  const info = await FileSystem.getInfoAsync(path);
  if (!info.exists) return null;
  try {
    const parsed: unknown = JSON.parse(await FileSystem.readAsStringAsync(path));
    if (!isValidHourContent(parsed, hourId)) {
      await FileSystem.deleteAsync(path, { idempotent: true });
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function isValidHourContent(value: unknown, hourId: AgpeyaHourId): value is AgpeyaHourContent {
  if (!value || typeof value !== 'object') return false;
  const record = value as { hourId?: unknown; sections?: unknown };
  if (record.hourId !== hourId || !Array.isArray(record.sections) || record.sections.length === 0) return false;
  return record.sections.every((section) => {
    if (!section || typeof section !== 'object') return false;
    const item = section as { content?: unknown; order?: unknown };
    return typeof item.content === 'string' && item.content.trim().length > 0 && typeof item.order === 'number';
  });
}

export async function isHourCached(hourId: AgpeyaHourId): Promise<boolean> {
  // expo-file-system legacy is intentionally unavailable on web. The web build
  // uses its bundled Agpeya content, so a cache miss is the correct result.
  try {
    return (await loadHour(hourId)) !== null;
  } catch {
    return false;
  }
}

export async function listCachedHours(): Promise<AgpeyaHourId[]> {
  if (!FileSystem.documentDirectory) return [];
  const info = await FileSystem.getInfoAsync(AGPEYA_DIR);
  if (!info.exists) return [];
  const validIds: AgpeyaHourId[] = ['prime', 'terce', 'sext', 'none', 'vespers', 'compline', 'midnight'];
  const files = await FileSystem.readDirectoryAsync(AGPEYA_DIR);
  return files.map((file) => file.replace('.json', '')).filter((id): id is AgpeyaHourId => validIds.includes(id as AgpeyaHourId));
}
