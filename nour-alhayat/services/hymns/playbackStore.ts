import AsyncStorage from '@react-native-async-storage/async-storage';
import { createPlaybackPosition, parsePlaybackPosition, playbackPositionKey, shouldPersistPlaybackPosition, type HymnPlaybackPosition } from './playbackPosition';

const memory = new Map<string, HymnPlaybackPosition>();
const writes = new Map<string, Promise<void>>();

export async function loadHymnPlaybackPosition(videoId: string): Promise<HymnPlaybackPosition | null> {
  if (!videoId) return null;
  const cached = memory.get(videoId);
  if (cached) return cached;
  const parsed = parsePlaybackPosition(videoId, await AsyncStorage.getItem(playbackPositionKey(videoId)));
  if (parsed) memory.set(videoId, parsed);
  return parsed;
}

export async function saveHymnPlaybackPosition(videoId: string, positionSeconds: number, durationSeconds = 0, minimumDeltaSeconds = 2): Promise<boolean> {
  const previous = await loadHymnPlaybackPosition(videoId);
  if (previous && !shouldPersistPlaybackPosition(previous.positionSeconds, positionSeconds, minimumDeltaSeconds)) return false;
  const next = createPlaybackPosition(videoId, positionSeconds, durationSeconds);
  if (!next) return false;
  memory.set(videoId, next);
  const previousWrite = writes.get(videoId) ?? Promise.resolve();
  const write = previousWrite.then(() => AsyncStorage.setItem(playbackPositionKey(videoId), JSON.stringify(next))).catch(() => undefined);
  writes.set(videoId, write);
  await write;
  if (writes.get(videoId) === write) writes.delete(videoId);
  return true;
}

export async function clearHymnPlaybackPosition(videoId: string): Promise<void> {
  memory.delete(videoId);
  await AsyncStorage.removeItem(playbackPositionKey(videoId));
}
