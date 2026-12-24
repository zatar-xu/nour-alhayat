const MEDIA_CACHE = 'mybible-media-v1';

function browserAvailable(): boolean {
  return typeof window !== 'undefined' && typeof caches !== 'undefined';
}

function mediaKey(id: string, kind: 'audio' | 'video'): Request {
  return new Request(`https://mybible.invalid/cache/${kind}/${encodeURIComponent(id)}`);
}

export async function cacheHymnMedia(id: string, kind: 'audio' | 'video', sourceUrl: string): Promise<void> {
  if (!browserAvailable()) return;
  try {
    const response = await fetch(sourceUrl, { mode: 'cors' });
    if (!response.ok && response.type !== 'opaque') return;
    const cache = await caches.open(MEDIA_CACHE);
    await cache.put(mediaKey(id, kind), response.clone());
  } catch {
    // Playback must not fail because background caching is unavailable.
  }
}

export async function getCachedHymnMediaUrl(id: string, kind: 'audio' | 'video'): Promise<string | null> {
  if (!browserAvailable()) return null;
  try {
    const response = await (await caches.open(MEDIA_CACHE)).match(mediaKey(id, kind));
    if (!response) return null;
    return URL.createObjectURL(await response.blob());
  } catch {
    return null;
  }
}

export async function getPwaStorageInfo(): Promise<{ usage: number; quota: number; persisted: boolean } | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
  try {
    const estimate = await navigator.storage.estimate();
    const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0, persisted };
  } catch {
    return null;
  }
}

export async function requestPwaStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
  try { return await navigator.storage.persist(); } catch { return false; }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 بایت';
  const units = ['بايت', 'KB', 'MB', 'GB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / (1024 ** index)).toFixed(index ? 1 : 0)} ${units[index]}`;
}
