import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { HymnSearchResult } from '@/types/hymn';

const SEARCH_DIR = `${FileSystem.documentDirectory ?? ''}hymns-search/`;
const TTL_MS = 24 * 60 * 60 * 1000;
const WEB_KEY = '@nour/web/hymn-search:';

function key(query: string): string {
  return query.trim().replace(/[^a-zA-Z0-9\u0600-\u06FF]/g, '_').slice(0, 80) || 'empty';
}

async function ensureDir(): Promise<void> {
  if (!FileSystem.documentDirectory) throw new Error('مساحة تخزين التطبيق غير متاحة');
  const info = await FileSystem.getInfoAsync(SEARCH_DIR);
  if (!info.exists) await FileSystem.makeDirectoryAsync(SEARCH_DIR, { intermediates: true });
}

export async function saveSearch(query: string, data: HymnSearchResult): Promise<void> {
  if (process.env.EXPO_OS === 'web') { await AsyncStorage.setItem(`${WEB_KEY}${key(query)}`, JSON.stringify(data)); return; }
  await ensureDir();
  await FileSystem.writeAsStringAsync(`${SEARCH_DIR}${key(query)}.json`, JSON.stringify(data), { encoding: FileSystem.EncodingType.UTF8 });
}

export async function loadSearch(query: string): Promise<HymnSearchResult | null> {
  if (process.env.EXPO_OS === 'web') {
    try {
      const storageKey = `${WEB_KEY}${key(query)}`;
      const data = JSON.parse(await AsyncStorage.getItem(storageKey) ?? 'null') as HymnSearchResult | null;
      // An empty response is a failed/temporary search, not a usable cache hit.
      // Returning it here used to prevent the network fallback from ever running.
      if (!data || !Array.isArray(data.results) || data.results.length === 0) {
        if (data) await AsyncStorage.removeItem(storageKey);
        return null;
      }
      return Date.now() - data.fetchedAt <= TTL_MS ? data : null;
    } catch { return null; }
  }
  if (!FileSystem.documentDirectory) return null;
  const path = `${SEARCH_DIR}${key(query)}.json`;
  const info = await FileSystem.getInfoAsync(path);
  if (!info.exists) return null;
  try {
    const data = JSON.parse(await FileSystem.readAsStringAsync(path)) as HymnSearchResult;
    // Never treat an empty result as a valid cache hit: it makes the UI show
    // "no hymns" forever until the TTL expires.
    if (!Array.isArray(data.results) || data.results.length === 0) {
      await FileSystem.deleteAsync(path, { idempotent: true });
      return null;
    }
    return Date.now() - data.fetchedAt <= TTL_MS ? data : null;
  } catch {
    return null;
  }
}
