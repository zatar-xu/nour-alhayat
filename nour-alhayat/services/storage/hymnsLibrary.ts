import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DownloadedHymn } from '@/types/hymn';

const LIBRARY_FILE = `${FileSystem.documentDirectory}hymns-library.json`;
const WEB_KEY = '@nour/web/hymns-library';

export async function getLibrary(): Promise<DownloadedHymn[]> {
  try {
    if (process.env.EXPO_OS === 'web') return JSON.parse(await AsyncStorage.getItem(WEB_KEY) ?? '[]') as DownloadedHymn[];
    const info = await FileSystem.getInfoAsync(LIBRARY_FILE);
    if (!info.exists) return [];
    const parsed: unknown = JSON.parse(await FileSystem.readAsStringAsync(LIBRARY_FILE));
    return Array.isArray(parsed) ? parsed as DownloadedHymn[] : [];
  } catch { return []; }
}

async function saveLibrary(items: DownloadedHymn[]): Promise<void> {
  if (process.env.EXPO_OS === 'web') { await AsyncStorage.setItem(WEB_KEY, JSON.stringify(items)); return; }
  await FileSystem.writeAsStringAsync(LIBRARY_FILE, JSON.stringify(items), { encoding: FileSystem.EncodingType.UTF8 });
}

export async function addToLibrary(item: DownloadedHymn): Promise<void> {
  const library = await getLibrary();
  // A downloaded hymn is one library item even though it has two cache files
  // (audio + video). Keeping one row prevents the same hymn from appearing
  // twice after the background audio/video cache completes.
  const next = library.filter((entry) => entry.videoId !== item.videoId);
  next.push(item);
  await saveLibrary(next);
}

export async function removeFromLibrary(videoId: string, type: 'video' | 'audio'): Promise<void> {
  const library = await getLibrary();
  const items = library.filter((entry) => entry.videoId === videoId);
  if (process.env.EXPO_OS !== 'web') await Promise.all(items.map((item) => FileSystem.deleteAsync(item.localUri, { idempotent: true })));
  // Remove both representations together. They belong to one offline hymn.
  await saveLibrary(library.filter((entry) => entry.videoId !== videoId));
}

export async function isInLibrary(videoId: string, type: 'video' | 'audio'): Promise<boolean> {
  return (await getLibrary()).some((entry) => entry.videoId === videoId && entry.type === type);
}
