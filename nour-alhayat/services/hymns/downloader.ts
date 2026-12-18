import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { HymnVideo } from '@/types/hymn';

const BACKEND = process.env.EXPO_PUBLIC_HYMNS_API_URL ?? 'http://localhost:3000';
const VIDEO_DIR = `${FileSystem.documentDirectory}hymns-video/`;
const AUDIO_DIR = `${FileSystem.documentDirectory}hymns-audio/`;
const STREAM_CACHE_TTL_MS = 4 * 60 * 1000;
const streamMemoryCache = new Map<string, { url: string; expiresAt: number }>();
const streamRequests = new Map<string, Promise<string>>();
const streamCacheKey = (videoId: string) => `@nour/hymns/stream-url/${videoId}`;

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try { return await fetch(url, { signal: controller.signal }); } finally { clearTimeout(timer); }
}

export async function getHymnStreamUrl(videoId: string): Promise<string> {
  const cached = streamMemoryCache.get(videoId);
  if (cached && cached.expiresAt > Date.now()) return cached.url;
  const stored = await AsyncStorage.getItem(streamCacheKey(videoId));
  if (stored) {
    try {
      const parsed = JSON.parse(stored) as { url?: string; expiresAt?: number };
      if (parsed.url && (parsed.expiresAt ?? 0) > Date.now()) {
        streamMemoryCache.set(videoId, { url: parsed.url, expiresAt: parsed.expiresAt! });
        return parsed.url;
      }
    } catch { /* stale cache */ }
  }
  const pending = streamRequests.get(videoId);
  if (pending) return pending;
  const sourceUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  const request = (async () => {
    const fallback = `${BACKEND}/api/stream?url=${encodeURIComponent(sourceUrl)}&type=audio`;
    try {
      const response = await fetchWithTimeout(`${BACKEND}/api/stream-url?url=${encodeURIComponent(sourceUrl)}&type=audio`, 8000);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = await response.json() as { streamUrl?: string };
      const url = typeof body.streamUrl === 'string' && body.streamUrl.startsWith('http') ? body.streamUrl : fallback;
      const expiresAt = Date.now() + STREAM_CACHE_TTL_MS;
      streamMemoryCache.set(videoId, { url, expiresAt });
      void AsyncStorage.setItem(streamCacheKey(videoId), JSON.stringify({ url, expiresAt }));
      return url;
    } catch { return fallback; }
  })();
  streamRequests.set(videoId, request);
  try { return await request; } finally { streamRequests.delete(videoId); }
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
  const download = FileSystem.createDownloadResumable(remoteUrl, localUri, {}, (progress) => {
    if (progress.totalBytesExpectedToWrite > 0) onProgress?.(progress.totalBytesWritten / progress.totalBytesExpectedToWrite);
  });
  const result = await download.downloadAsync();
  if (!result || result.status !== 200) {
    await FileSystem.deleteAsync(localUri, { idempotent: true });
    throw new Error('فشل التنزيل من الخادم');
  }
  return localUri;
}

export async function downloadHymnMedia(video: HymnVideo, onProgress?: (progress: number) => void): Promise<{ audioUri: string; videoUri: string }> {
  await Promise.all([ensureDirectory(VIDEO_DIR), ensureDirectory(AUDIO_DIR)]);
  const sourceUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}`;
  const audioUri = `${AUDIO_DIR}${video.videoId}.mp3`;
  const videoUri = `${VIDEO_DIR}${video.videoId}.mp4`;
  await downloadRemote(`${BACKEND}/api/download?url=${encodeURIComponent(sourceUrl)}&type=audio`, audioUri, (progress) => onProgress?.(progress * 0.5));
  try {
    await downloadRemote(`${BACKEND}/api/download?url=${encodeURIComponent(sourceUrl)}&type=video`, videoUri, (progress) => onProgress?.(0.5 + progress * 0.5));
  } catch (error) {
    await FileSystem.deleteAsync(audioUri, { idempotent: true });
    throw error;
  }
  return { audioUri, videoUri };
}

export async function downloadHymn(video: HymnVideo, type: 'video' | 'audio', onProgress?: (progress: number) => void): Promise<string> {
  const directory = type === 'video' ? VIDEO_DIR : AUDIO_DIR;
  const extension = type === 'video' ? 'mp4' : 'mp3';
  await ensureDirectory(directory);
  const localUri = `${directory}${video.videoId}.${extension}`;
  const sourceUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}`;
  const remoteUrl = `${BACKEND}/api/download?url=${encodeURIComponent(sourceUrl)}&type=${type}`;
  return downloadRemote(remoteUrl, localUri, onProgress);
}

export async function isHymnDownloaded(videoId: string, type: 'video' | 'audio'): Promise<boolean> {
  const directory = type === 'video' ? VIDEO_DIR : AUDIO_DIR;
  const extension = type === 'video' ? 'mp4' : 'mp3';
  const info = await FileSystem.getInfoAsync(`${directory}${videoId}.${extension}`);
  return info.exists;
}
