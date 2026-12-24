import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BibleChapter } from '@/types/bible';

const BIBLE_DIR = `${FileSystem.documentDirectory ?? ''}bible/`;
const WEB_KEY = '@nour/web/bible:';

async function ensureDocumentDirectory(): Promise<void> {
  if (!FileSystem.documentDirectory) throw new Error('مساحة تخزين التطبيق غير متاحة');
}

async function ensureDir(path: string): Promise<void> {
  await ensureDocumentDirectory();
  const info = await FileSystem.getInfoAsync(path);
  if (!info.exists) await FileSystem.makeDirectoryAsync(path, { intermediates: true });
}

export async function saveChapter(bookId: string, chapter: number, data: BibleChapter): Promise<void> {
  if (process.env.EXPO_OS === 'web') { await AsyncStorage.setItem(`${WEB_KEY}${bookId}:${chapter}`, JSON.stringify(data)); return; }
  const dir = `${BIBLE_DIR}${bookId}/`;
  await ensureDir(dir);
  await FileSystem.writeAsStringAsync(`${dir}${chapter}.json`, JSON.stringify(data), {
    encoding: FileSystem.EncodingType.UTF8,
  });
}

export async function loadChapter(bookId: string, chapter: number): Promise<BibleChapter | null> {
  if (process.env.EXPO_OS === 'web') {
    try { return JSON.parse(await AsyncStorage.getItem(`${WEB_KEY}${bookId}:${chapter}`) ?? 'null') as BibleChapter | null; } catch { return null; }
  }
  await ensureDocumentDirectory();
  const path = `${BIBLE_DIR}${bookId}/${chapter}.json`;
  const info = await FileSystem.getInfoAsync(path);
  if (!info.exists) return null;
  try {
    const content = await FileSystem.readAsStringAsync(path);
    return JSON.parse(content) as BibleChapter;
  } catch {
    return null;
  }
}

export async function isChapterCached(bookId: string, chapter: number): Promise<boolean> {
  if (process.env.EXPO_OS === 'web') return Boolean(await AsyncStorage.getItem(`${WEB_KEY}${bookId}:${chapter}`));
  await ensureDocumentDirectory();
  const info = await FileSystem.getInfoAsync(`${BIBLE_DIR}${bookId}/${chapter}.json`);
  return info.exists;
}

export async function getCachedChapters(bookId: string): Promise<number[]> {
  await ensureDocumentDirectory();
  const dir = `${BIBLE_DIR}${bookId}/`;
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) return [];
  const files = await FileSystem.readDirectoryAsync(dir);
  return files
    .filter((file) => file.endsWith('.json'))
    .map((file) => Number.parseInt(file.replace('.json', ''), 10))
    .filter(Number.isFinite);
}
