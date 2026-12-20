import AsyncStorage from '@react-native-async-storage/async-storage';
import { createPlaybackPosition, parsePlaybackPosition, playbackPositionKey, shouldPersistPlaybackPosition, type HymnPlaybackPosition } from './playbackPosition';

const memory = new Map<string, HymnPlaybackPosition>();
const writes = new Map<string, Promise<boolean>>();

export async function loadHymnPlaybackPosition(videoId: string): Promise<HymnPlaybackPosition | null> {
  if (!videoId) return null;
  const cached = memory.get(videoId);
  if (cached) return cached;
  const parsed = parsePlaybackPosition(videoId, await AsyncStorage.getItem(playbackPositionKey(videoId)));
  if (parsed) memory.set(videoId, parsed);
  return parsed;
}

export async function saveHymnPlaybackPosition(videoId: string, positionSeconds: number, durationSeconds = 0, minimumDeltaSeconds = 2): Promise<boolean> {
  if (!videoId.trim()) return false;
  // Serialize the read/compare/write as one unit. Computing `next` before
  // entering the queue allowed concurrent ticks to write an older position
  // after a newer one had already been persisted.
  const previousWrite = writes.get(videoId) ?? Promise.resolve(true);
  const write = previousWrite.then(async () => {
    const previous = await loadHymnPlaybackPosition(videoId);
    if (previous && !shouldPersistPlaybackPosition(previous.positionSeconds, positionSeconds, minimumDeltaSeconds)) return false;
    const next = createPlaybackPosition(videoId, positionSeconds, durationSeconds);
    if (!next) return false;
    memory.set(videoId, next);
    await AsyncStorage.setItem(playbackPositionKey(videoId), JSON.stringify(next));
    return true;
  }).catch(() => false);
  writes.set(videoId, write);
  try { return await write; } finally { if (writes.get(videoId) === write) writes.delete(videoId); }
}

export async function clearHymnPlaybackPosition(videoId: string): Promise<void> {
  memory.delete(videoId);
  const previousWrite = writes.get(videoId) ?? Promise.resolve(true);
  const clear = previousWrite.then(() => AsyncStorage.removeItem(playbackPositionKey(videoId))).then(() => undefined);
  writes.set(videoId, clear.then(() => true));
  try { await clear; } finally { writes.delete(videoId); }
}
