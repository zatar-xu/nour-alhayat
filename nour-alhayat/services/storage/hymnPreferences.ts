import AsyncStorage from '@react-native-async-storage/async-storage';
import { HymnVideo } from '@/types/hymn';

const LIKED_KEY = '@nour/hymns/liked-v1';
const QUEUE_KEY = '@nour/hymns/queue-v1';

async function readItems(key: string): Promise<HymnVideo[]> {
  try {
    const value = JSON.parse((await AsyncStorage.getItem(key)) ?? '[]') as unknown;
    return Array.isArray(value) ? value as HymnVideo[] : [];
  } catch {
    return [];
  }
}

async function writeItems(key: string, items: HymnVideo[]): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(items.slice(0, 500)));
}

export async function getLikedHymns(): Promise<HymnVideo[]> {
  return readItems(LIKED_KEY);
}

export async function isHymnLiked(videoId: string): Promise<boolean> {
  return (await getLikedHymns()).some((item) => item.videoId === videoId);
}

export async function toggleHymnLiked(video: HymnVideo): Promise<boolean> {
  const items = await getLikedHymns();
  const liked = items.some((item) => item.videoId === video.videoId);
  await writeItems(LIKED_KEY, liked ? items.filter((item) => item.videoId !== video.videoId) : [video, ...items]);
  return !liked;
}

export async function getHymnQueue(): Promise<HymnVideo[]> {
  return readItems(QUEUE_KEY);
}

export async function addHymnToQueue(video: HymnVideo): Promise<void> {
  const items = await getHymnQueue();
  await writeItems(QUEUE_KEY, [...items.filter((item) => item.videoId !== video.videoId), video]);
}

export async function removeHymnFromQueue(videoId: string): Promise<void> {
  await writeItems(QUEUE_KEY, (await getHymnQueue()).filter((item) => item.videoId !== videoId));
}

export async function clearHymnQueue(): Promise<void> {
  await AsyncStorage.removeItem(QUEUE_KEY);
}
