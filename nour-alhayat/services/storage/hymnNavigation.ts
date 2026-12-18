import AsyncStorage from '@react-native-async-storage/async-storage';
import { HymnVideo } from '@/types/hymn';

const KEY = '@nour/hymns/navigation-v1';

export async function saveHymnNavigation(items: HymnVideo[], currentVideoId: string): Promise<void> {
  const unique = items.filter((item, index, all) => all.findIndex((candidate) => candidate.videoId === item.videoId) === index);
  await AsyncStorage.setItem(KEY, JSON.stringify({ items: unique.slice(0, 100), currentVideoId }));
}

export async function getHymnNavigation(): Promise<{ items: HymnVideo[]; currentVideoId: string } | null> {
  try {
    const value = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null') as { items?: HymnVideo[]; currentVideoId?: string } | null;
    if (!value?.items?.length || !value.currentVideoId) return null;
    return { items: value.items, currentVideoId: value.currentVideoId };
  } catch {
    return null;
  }
}
