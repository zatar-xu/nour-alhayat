import type { HymnLyrics } from '@/types/lyrics';

export const HYMN_MANIFEST_VERSION = 1;
export const MAX_MANIFEST_ENTRIES = 500;

export type HymnAssetKind = 'audio' | 'video';

export type HymnManifestAsset = {
  kind: HymnAssetKind;
  uri: string;
  sizeBytes: number;
  createdAt: number;
  lastAccessedAt: number;
};

export type HymnManifestLyrics = {
  source: HymnLyrics['source'];
  lineCount: number;
  wordSynced: boolean;
  synced: boolean;
  updatedAt: number;
};

export type HymnManifestEntry = {
  videoId: string;
  title?: string;
  assets: HymnManifestAsset[];
  lyrics?: HymnManifestLyrics;
  updatedAt: number;
};

export type HymnCacheManifest = {
  version: typeof HYMN_MANIFEST_VERSION;
  entries: HymnManifestEntry[];
};

export type EvictionCandidate = { videoId: string; kind: HymnAssetKind; uri: string; sizeBytes: number; lastAccessedAt: number };

const validId = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{1,128}$/u.test(value);
const validUri = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 2048;
const validTimestamp = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const validLyrics = (value: unknown): value is HymnManifestLyrics => {
  if (!value || typeof value !== 'object') return false;
  const lyrics = value as HymnManifestLyrics;
  return ['cache', 'lrclib', 'lyrics.ovh', 'youtube', 'whisper', 'ai'].includes(lyrics.source) && Number.isSafeInteger(lyrics.lineCount) && lyrics.lineCount >= 0 && typeof lyrics.wordSynced === 'boolean' && typeof lyrics.synced === 'boolean' && validTimestamp(lyrics.updatedAt);
};

export function emptyHymnManifest(): HymnCacheManifest {
  return { version: HYMN_MANIFEST_VERSION, entries: [] };
}

export function validateHymnManifest(value: unknown): HymnCacheManifest {
  if (!value || typeof value !== 'object') return emptyHymnManifest();
  const candidate = value as Partial<HymnCacheManifest>;
  if (candidate.version !== HYMN_MANIFEST_VERSION || !Array.isArray(candidate.entries)) return emptyHymnManifest();
  const entries = candidate.entries.filter((entry): entry is HymnManifestEntry => {
    if (!entry || typeof entry !== 'object' || !validId(entry.videoId) || !Array.isArray(entry.assets) || !validTimestamp(entry.updatedAt)) return false;
    return entry.assets.every((asset) => asset && (asset.kind === 'audio' || asset.kind === 'video') && validUri(asset.uri) && validTimestamp(asset.createdAt) && validTimestamp(asset.lastAccessedAt) && Number.isSafeInteger(asset.sizeBytes) && asset.sizeBytes > 1024) && (entry.lyrics === undefined || validLyrics(entry.lyrics));
  }).slice(0, MAX_MANIFEST_ENTRIES);
  return { version: HYMN_MANIFEST_VERSION, entries };
}

export function upsertHymnAsset(manifest: HymnCacheManifest, input: { videoId: string; title?: string; asset: HymnManifestAsset }, now = Date.now()): HymnCacheManifest {
  if (!validId(input.videoId) || !validUri(input.asset.uri) || !Number.isSafeInteger(input.asset.sizeBytes) || input.asset.sizeBytes <= 1024) return manifest;
  const entries = manifest.entries.filter((entry) => entry.videoId !== input.videoId);
  const previous = manifest.entries.find((entry) => entry.videoId === input.videoId);
  const assets = [...(previous?.assets ?? []).filter((asset) => asset.kind !== input.asset.kind), { ...input.asset, lastAccessedAt: now }];
  entries.unshift({ videoId: input.videoId, title: input.title ?? previous?.title, assets, lyrics: previous?.lyrics, updatedAt: now });
  return { version: HYMN_MANIFEST_VERSION, entries: entries.slice(0, MAX_MANIFEST_ENTRIES) };
}

export function upsertHymnLyrics(manifest: HymnCacheManifest, videoId: string, lyrics: HymnLyrics, now = Date.now()): HymnCacheManifest {
  if (!validId(videoId) || (!lyrics.lines.length && !lyrics.plainLyrics?.trim())) return manifest;
  const existing = manifest.entries.find((entry) => entry.videoId === videoId);
  const entries = manifest.entries.filter((entry) => entry.videoId !== videoId);
  entries.unshift({ videoId, assets: existing?.assets ?? [], title: existing?.title, lyrics: { source: lyrics.source, lineCount: lyrics.lines.length, wordSynced: lyrics.wordSynced, synced: lyrics.synced, updatedAt: now }, updatedAt: now });
  return { version: HYMN_MANIFEST_VERSION, entries };
}

export function touchHymnAsset(manifest: HymnCacheManifest, videoId: string, kind: HymnAssetKind, now = Date.now()): HymnCacheManifest {
  return { version: HYMN_MANIFEST_VERSION, entries: manifest.entries.map((entry) => entry.videoId !== videoId ? entry : { ...entry, assets: entry.assets.map((asset) => asset.kind === kind ? { ...asset, lastAccessedAt: now } : asset), updatedAt: now }) };
}

export function planHymnEvictions(manifest: HymnCacheManifest, maxBytes: number): EvictionCandidate[] {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) return [];
  const assets = manifest.entries.flatMap((entry) => entry.assets.map((asset) => ({ videoId: entry.videoId, kind: asset.kind, uri: asset.uri, sizeBytes: asset.sizeBytes, lastAccessedAt: asset.lastAccessedAt })));
  let total = assets.reduce((sum, asset) => sum + asset.sizeBytes, 0);
  if (total <= maxBytes) return [];
  const result: EvictionCandidate[] = [];
  for (const asset of assets.sort((a, b) => a.lastAccessedAt - b.lastAccessedAt)) {
    if (total <= maxBytes) break;
    result.push(asset);
    total -= asset.sizeBytes;
  }
  return result;
}

export function removeHymnAsset(manifest: HymnCacheManifest, videoId: string, kind: HymnAssetKind): HymnCacheManifest {
  return { version: HYMN_MANIFEST_VERSION, entries: manifest.entries.map((entry) => entry.videoId !== videoId ? entry : { ...entry, assets: entry.assets.filter((asset) => asset.kind !== kind) }).filter((entry) => entry.assets.length || entry.lyrics) };
}
