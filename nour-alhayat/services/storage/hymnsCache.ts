import * as FileSystem from 'expo-file-system/legacy';
import { HymnSearchResult } from '@/types/hymn';

const SEARCH_DIR = `${FileSystem.documentDirectory ?? ''}hymns-search/`;
const TTL_MS = 24 * 60 * 60 * 1000;

function key(query: string): string {
  return query.trim().replace(/[^a-zA-Z0-9\u0600-\u06FF]/g, '_').slice(0, 80) || 'empty';
}

async function ensureDir(): Promise<void> {
  if (!FileSystem.documentDirectory) throw new Error('مساحة تخزين التطبيق غير متاحة');
  const info = await FileSystem.getInfoAsync(SEARCH_DIR);
  if (!info.exists) await FileSystem.makeDirectoryAsync(SEARCH_DIR, { intermediates: true });
}

export async function saveSearch(query: string, data: HymnSearchResult): Promise<void> {
  await ensureDir();
  await FileSystem.writeAsStringAsync(`${SEARCH_DIR}${key(query)}.json`, JSON.stringify(data), { encoding: FileSystem.EncodingType.UTF8 });
}

export async function loadSearch(query: string): Promise<HymnSearchResult | null> {
  if (!FileSystem.documentDirectory) return null;
  const path = `${SEARCH_DIR}${key(query)}.json`;
  const info = await FileSystem.getInfoAsync(path);
  if (!info.exists) return null;
  try {
    const data = JSON.parse(await FileSystem.readAsStringAsync(path)) as HymnSearchResult;
    return Date.now() - data.fetchedAt <= TTL_MS ? data : null;
  } catch {
    return null;
  }
}
