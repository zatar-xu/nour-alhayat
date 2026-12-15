import * as FileSystem from 'expo-file-system/legacy';
import { AgpeyaHourContent, AgpeyaHourId } from '@/types/agpeya';

const AGPEYA_DIR = `${FileSystem.documentDirectory ?? ''}agpeya/`;

async function ensureDir(): Promise<void> {
  if (!FileSystem.documentDirectory) throw new Error('مساحة تخزين التطبيق غير متاحة');
  const info = await FileSystem.getInfoAsync(AGPEYA_DIR);
  if (!info.exists) await FileSystem.makeDirectoryAsync(AGPEYA_DIR, { intermediates: true });
}

export async function saveHour(hourId: AgpeyaHourId, data: AgpeyaHourContent): Promise<void> {
  await ensureDir();
  await FileSystem.writeAsStringAsync(`${AGPEYA_DIR}${hourId}.json`, JSON.stringify(data), { encoding: FileSystem.EncodingType.UTF8 });
}

export async function loadHour(hourId: AgpeyaHourId): Promise<AgpeyaHourContent | null> {
  if (!FileSystem.documentDirectory) return null;
  const path = `${AGPEYA_DIR}${hourId}.json`;
  const info = await FileSystem.getInfoAsync(path);
  if (!info.exists) return null;
  try {
    return JSON.parse(await FileSystem.readAsStringAsync(path)) as AgpeyaHourContent;
  } catch {
    return null;
  }
}

export async function isHourCached(hourId: AgpeyaHourId): Promise<boolean> {
  if (!FileSystem.documentDirectory) return false;
  const info = await FileSystem.getInfoAsync(`${AGPEYA_DIR}${hourId}.json`);
  return info.exists;
}

export async function listCachedHours(): Promise<AgpeyaHourId[]> {
  if (!FileSystem.documentDirectory) return [];
  const info = await FileSystem.getInfoAsync(AGPEYA_DIR);
  if (!info.exists) return [];
  const validIds: AgpeyaHourId[] = ['prime', 'terce', 'sext', 'none', 'vespers', 'compline', 'midnight'];
  const files = await FileSystem.readDirectoryAsync(AGPEYA_DIR);
  return files.map((file) => file.replace('.json', '')).filter((id): id is AgpeyaHourId => validIds.includes(id as AgpeyaHourId));
}
