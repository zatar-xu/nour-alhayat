import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { emptyHymnManifest, planHymnEvictions, removeHymnAsset, touchHymnAsset, upsertHymnAsset, upsertHymnLyrics, validateHymnManifest, type HymnAssetKind, type HymnCacheManifest, type HymnManifestAsset } from './hymnManifest';
import type { HymnLyrics } from '@/types/lyrics';

const STORAGE_KEY = '@nour/hymns/cache-manifest-v1';
const DEFAULT_MAX_BYTES = 512 * 1024 * 1024;
const documentDirectory = FileSystem.documentDirectory ?? '';

async function readManifest(): Promise<HymnCacheManifest> {
  try { return validateHymnManifest(JSON.parse(await AsyncStorage.getItem(STORAGE_KEY) ?? 'null')); } catch { return emptyHymnManifest(); }
}

async function writeManifest(manifest: HymnCacheManifest): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(manifest));
}

function isSafeCacheUri(uri: string): boolean {
  return Boolean(documentDirectory) && uri.startsWith(documentDirectory) && (uri.includes('/hymns-audio/') || uri.includes('/hymns-video/')) && !uri.includes('..');
}

export async function recordHymnAsset(videoId: string, title: string | undefined, asset: HymnManifestAsset): Promise<void> {
  const next = upsertHymnAsset(await readManifest(), { videoId, title, asset });
  await writeManifest(next);
  await evictHymnCache();
}

export async function recordHymnLyrics(videoId: string, lyrics: HymnLyrics): Promise<void> {
  const current = await readManifest();
  const next = upsertHymnLyrics(current, videoId, lyrics);
  if (JSON.stringify(next) !== JSON.stringify(current)) await writeManifest(next);
}

export async function touchHymnCacheAsset(videoId: string, kind: HymnAssetKind): Promise<void> {
  await writeManifest(touchHymnAsset(await readManifest(), videoId, kind));
}

export async function evictHymnCache(maxBytes = DEFAULT_MAX_BYTES): Promise<string[]> {
  const manifest = await readManifest();
  const candidates = planHymnEvictions(manifest, maxBytes).filter((candidate) => isSafeCacheUri(candidate.uri));
  let next = manifest;
  const removed: string[] = [];
  for (const candidate of candidates) {
    const info = await FileSystem.getInfoAsync(candidate.uri);
    if (info.exists) await FileSystem.deleteAsync(candidate.uri, { idempotent: true });
    next = removeHymnAsset(next, candidate.videoId, candidate.kind);
    removed.push(candidate.uri);
  }
  if (removed.length) await writeManifest(next);
  return removed;
}

export async function clearHymnManifestAsset(videoId: string, kind: HymnAssetKind): Promise<void> {
  await writeManifest(removeHymnAsset(await readManifest(), videoId, kind));
}
