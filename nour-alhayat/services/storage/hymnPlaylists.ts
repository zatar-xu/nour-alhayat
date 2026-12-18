import AsyncStorage from '@react-native-async-storage/async-storage';
import { HymnPlaylist, HymnVideo } from '@/types/hymn';

const KEY = '@nour/hymns/playlists-v1';

async function read(): Promise<HymnPlaylist[]> {
  try {
    const value = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]') as unknown;
    return Array.isArray(value) ? value as HymnPlaylist[] : [];
  } catch {
    return [];
  }
}

async function write(items: HymnPlaylist[]): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(items.slice(0, 100)));
}

export async function getHymnPlaylists(): Promise<HymnPlaylist[]> {
  return read();
}

export async function createHymnPlaylist(name: string, description = ''): Promise<HymnPlaylist> {
  const now = Date.now();
  const playlist: HymnPlaylist = { id: `playlist-${now}`, name: name.trim(), description, items: [], createdAt: now, updatedAt: now };
  await write([playlist, ...(await read())]);
  return playlist;
}

export async function addHymnToPlaylist(playlistId: string, hymn: HymnVideo): Promise<void> {
  const items = await read();
  await write(items.map((playlist) => playlist.id !== playlistId ? playlist : {
    ...playlist,
    items: [...playlist.items.filter((item) => item.videoId !== hymn.videoId), hymn],
    updatedAt: Date.now(),
  }));
}

export async function removeHymnFromPlaylist(playlistId: string, videoId: string): Promise<void> {
  const items = await read();
  await write(items.map((playlist) => playlist.id !== playlistId ? playlist : {
    ...playlist,
    items: playlist.items.filter((item) => item.videoId !== videoId),
    updatedAt: Date.now(),
  }));
}

export async function deleteHymnPlaylist(playlistId: string): Promise<void> {
  await write((await read()).filter((playlist) => playlist.id !== playlistId));
}
