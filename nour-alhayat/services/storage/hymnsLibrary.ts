import * as FileSystem from 'expo-file-system/legacy';
import { DownloadedHymn } from '@/types/hymn';

const LIBRARY_FILE = `${FileSystem.documentDirectory}hymns-library.json`;

export async function getLibrary(): Promise<DownloadedHymn[]> {
  try {
    const info = await FileSystem.getInfoAsync(LIBRARY_FILE);
    if (!info.exists) return [];
    const parsed: unknown = JSON.parse(await FileSystem.readAsStringAsync(LIBRARY_FILE));
    return Array.isArray(parsed) ? parsed as DownloadedHymn[] : [];
  } catch { return []; }
}

async function saveLibrary(items: DownloadedHymn[]): Promise<void> {
  await FileSystem.writeAsStringAsync(LIBRARY_FILE, JSON.stringify(items), { encoding: FileSystem.EncodingType.UTF8 });
}

export async function addToLibrary(item: DownloadedHymn): Promise<void> {
  const library = await getLibrary();
  const next = library.filter((entry) => !(entry.videoId === item.videoId && entry.type === item.type));
  next.push(item);
  await saveLibrary(next);
}

export async function removeFromLibrary(videoId: string, type: 'video' | 'audio'): Promise<void> {
  const library = await getLibrary();
  const item = library.find((entry) => entry.videoId === videoId && entry.type === type);
  if (item) await FileSystem.deleteAsync(item.localUri, { idempotent: true });
  await saveLibrary(library.filter((entry) => !(entry.videoId === videoId && entry.type === type)));
}

export async function isInLibrary(videoId: string, type: 'video' | 'audio'): Promise<boolean> {
  return (await getLibrary()).some((entry) => entry.videoId === videoId && entry.type === type);
}
