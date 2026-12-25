import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { HymnVideo } from '@/types/hymn';
import { recordHymnAsset, touchHymnCacheAsset } from '@/services/storage/hymnManifestStore';

// Public Railway endpoint is the web-safe fallback. CI cannot read a local
// .env file, and localhost would turn every web request into a 401/connection
// failure. Native builds can still override this with EXPO_PUBLIC_HYMNS_API_URL.
const configuredBackend = process.env.EXPO_PUBLIC_HYMNS_API_URL?.replace(/\/$/, '');
const BACKEND = (configuredBackend === 'https://nour-alhayat-production.up.railway.app' ? 'https://nour-alhayat-backend-production.up.railway.app' : configuredBackend || 'https://nour-alhayat-backend-production.up.railway.app');
const VIDEO_DIR = `${FileSystem.documentDirectory}hymns-video/`;
const AUDIO_DIR = `${FileSystem.documentDirectory}hymns-audio/`;
const STREAM_CACHE_TTL_MS = 4 * 60 * 1000;
const streamMemoryCache = new Map<string, { url: string; expiresAt: number }>();
const streamRequests = new Map<string, Promise<string>>();
const streamCacheKey = (videoId: string, type: 'audio' | 'video') => `@nour/hymns/stream-url/${type}:${videoId}`;
const downloadRequests = new Map<string, Promise<string>>();
const mediaRequests = new Map<string, Promise<{ audioUri: string; videoUri: string }>>();

export function getHymnProxyStreamUrl(videoId: string, type: 'audio' | 'video' = 'audio'): string {
  const sourceUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  return `${BACKEND}/api/${type === 'audio' ? 'stream' : 'video-stream'}?url=${encodeURIComponent(sourceUrl)}&type=${type}`;
}

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try { return await fetch(url, { signal: controller.signal }); } finally { clearTimeout(timer); }
}

export async function getHymnStreamUrl(videoId: string): Promise<string> {
  return getResolvedStreamUrl(videoId, 'audio');
}

export async function getHymnVideoDirectStreamUrl(videoId: string): Promise<string> {
  return getResolvedStreamUrl(videoId, 'video');
}

async function getResolvedStreamUrl(videoId: string, type: 'audio' | 'video'): Promise<string> {
  const requestKey = `${type}:${videoId}`;
  const cached = streamMemoryCache.get(requestKey);
  if (cached && cached.expiresAt > Date.now()) return cached.url;
  const stored = await AsyncStorage.getItem(streamCacheKey(videoId, type));
  if (stored) {
    try {
      const parsed = JSON.parse(stored) as { url?: string; expiresAt?: number };
      if (parsed.url && (parsed.expiresAt ?? 0) > Date.now()) {
        streamMemoryCache.set(requestKey, { url: parsed.url, expiresAt: parsed.expiresAt! });
        return parsed.url;
      }
    } catch { /* stale cache */ }
  }
  const pending = streamRequests.get(requestKey);
  if (pending) return pending;
  const sourceUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  const request = (async () => {
    const fallback = `${BACKEND}/api/${type === 'audio' ? 'stream' : 'video-stream'}?url=${encodeURIComponent(sourceUrl)}&type=${type}`;
    try {
      const response = await fetchWithTimeout(`${BACKEND}/api/stream-url?url=${encodeURIComponent(sourceUrl)}&type=${type}`, 8000);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = await response.json() as { streamUrl?: string };
      const url = typeof body.streamUrl === 'string' && body.streamUrl.startsWith('http') ? body.streamUrl : fallback;
      const expiresAt = Date.now() + STREAM_CACHE_TTL_MS;
      streamMemoryCache.set(requestKey, { url, expiresAt });
      void AsyncStorage.setItem(streamCacheKey(videoId, type), JSON.stringify({ url, expiresAt }));
      return url;
    } catch { return fallback; }
  })();
  streamRequests.set(requestKey, request);
  try { return await request; } finally { streamRequests.delete(requestKey); }
}

export async function getHymnVideoStreamUrl(videoId: string): Promise<string> {
  const sourceUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  return `${BACKEND}/api/video-stream?url=${encodeURIComponent(sourceUrl)}&type=video`;
}

async function ensureDirectory(directory: string): Promise<void> {
  const info = await FileSystem.getInfoAsync(directory);
  if (!info.exists) await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
}

async function downloadRemote(remoteUrl: string, localUri: string, onProgress?: (progress: number) => void): Promise<string> {
  const partialUri = `${localUri}.part`;
  await FileSystem.deleteAsync(partialUri, { idempotent: true });
  const download = FileSystem.createDownloadResumable(remoteUrl, partialUri, {}, (progress) => {
    if (progress.totalBytesExpectedToWrite > 0) onProgress?.(progress.totalBytesWritten / progress.totalBytesExpectedToWrite);
  });
  try {
    const result = await download.downloadAsync();
    if (!result || result.status !== 200) throw new Error('فشل التنزيل من الخادم');
    const info = await FileSystem.getInfoAsync(partialUri);
    if (!info.exists || (info.size ?? 0) < 1024) throw new Error('ملف الوسائط غير مكتمل');
    await FileSystem.deleteAsync(localUri, { idempotent: true });
    await FileSystem.moveAsync({ from: partialUri, to: localUri });
    return localUri;
  } catch (error) {
    await FileSystem.deleteAsync(partialUri, { idempotent: true });
    throw error;
  }
}

export async function downloadHymnMedia(video: HymnVideo, onProgress?: (progress: number) => void): Promise<{ audioUri: string; videoUri: string }> {
  const key = `media:${video.videoId}`;
  const running = mediaRequests.get(key);
  if (running) return running;
  const request = downloadHymnMediaOnce(video, onProgress);
  mediaRequests.set(key, request);
  try { return await request; } finally { mediaRequests.delete(key); }
}

async function downloadHymnMediaOnce(video: HymnVideo, onProgress?: (progress: number) => void): Promise<{ audioUri: string; videoUri: string }> {
  await Promise.all([ensureDirectory(VIDEO_DIR), ensureDirectory(AUDIO_DIR)]);
  const sourceUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}`;
  const audioUri = `${AUDIO_DIR}${video.videoId}.mp3`;
  const videoUri = `${VIDEO_DIR}${video.videoId}.mp4`;
  const ensureCached = async (type: 'audio' | 'video', progressStart: number, progressSpan: number) => {
    const existing = await FileSystem.getInfoAsync(type === 'audio' ? audioUri : videoUri);
    if (existing.exists && (existing.size ?? 0) > 1024) {
      onProgress?.(progressStart + progressSpan);
      await touchHymnCacheAsset(video.videoId, type);
      return type === 'audio' ? audioUri : videoUri;
    }
    const remote = `${BACKEND}/api/download?url=${encodeURIComponent(sourceUrl)}&type=${type}`;
    return downloadRemote(remote, type === 'audio' ? audioUri : videoUri, (progress) => onProgress?.(progressStart + progress * progressSpan));
  };
  // Audio and video are independent cache objects. Download them in parallel
  // after playback has already started, but never delete a valid cache file.
  try {
    await Promise.all([
      ensureCached('audio', 0, 0.5),
      ensureCached('video', 0.5, 0.5),
    ]);
  } catch (error) {
    await Promise.all([
      FileSystem.deleteAsync(audioUri, { idempotent: true }),
      FileSystem.deleteAsync(videoUri, { idempotent: true }),
    ]);
    throw error;
  }
  const [audioInfo, videoInfo] = await Promise.all([FileSystem.getInfoAsync(audioUri), FileSystem.getInfoAsync(videoUri)]);
  if (audioInfo.exists && (audioInfo.size ?? 0) > 1024) await recordHymnAsset(video.videoId, video.title, { kind: 'audio', uri: audioUri, sizeBytes: audioInfo.size!, createdAt: Date.now(), lastAccessedAt: Date.now() });
  if (videoInfo.exists && (videoInfo.size ?? 0) > 1024) await recordHymnAsset(video.videoId, video.title, { kind: 'video', uri: videoUri, sizeBytes: videoInfo.size!, createdAt: Date.now(), lastAccessedAt: Date.now() });
  return { audioUri, videoUri };
}

export async function downloadHymn(video: HymnVideo, type: 'video' | 'audio', onProgress?: (progress: number) => void): Promise<string> {
  const key = `${type}:${video.videoId}`;
  const running = downloadRequests.get(key);
  if (running) return running;
  // Register before the first await so two callers cannot both pass the
  // filesystem check and create duplicate .part downloads.
  const request = (async () => {
    const directory = type === 'video' ? VIDEO_DIR : AUDIO_DIR;
    const extension = type === 'video' ? 'mp4' : 'mp3';
    await ensureDirectory(directory);
    const localUri = `${directory}${video.videoId}.${extension}`;
    const existing = await FileSystem.getInfoAsync(localUri);
    if (existing.exists && (existing.size ?? 0) > 1024) {
      onProgress?.(1);
      await touchHymnCacheAsset(video.videoId, type);
      return localUri;
    }
    const sourceUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}`;
    const remoteUrl = `${BACKEND}/api/download?url=${encodeURIComponent(sourceUrl)}&type=${type}`;
    const uri = await downloadRemote(remoteUrl, localUri, onProgress);
    const info = await FileSystem.getInfoAsync(uri);
    if (info.exists && (info.size ?? 0) > 1024) await recordHymnAsset(video.videoId, video.title, { kind: type, uri, sizeBytes: info.size!, createdAt: Date.now(), lastAccessedAt: Date.now() });
    return uri;
  })();
  const settled = request.finally(() => { if (downloadRequests.get(key) === settled) downloadRequests.delete(key); });
  downloadRequests.set(key, settled);
  return settled;
}

export async function isHymnDownloaded(videoId: string, type: 'video' | 'audio'): Promise<boolean> {
  const directory = type === 'video' ? VIDEO_DIR : AUDIO_DIR;
  const extension = type === 'video' ? 'mp4' : 'mp3';
  const info = await FileSystem.getInfoAsync(`${directory}${videoId}.${extension}`);
  return info.exists && (info.size ?? 0) > 1024;
}
