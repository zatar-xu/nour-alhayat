import * as FileSystem from 'expo-file-system/legacy';
import { HymnVideo } from '@/types/hymn';

const BACKEND = process.env.EXPO_PUBLIC_HYMNS_API_URL ?? 'http://localhost:3000';
const VIDEO_DIR = `${FileSystem.documentDirectory}hymns-video/`;
const AUDIO_DIR = `${FileSystem.documentDirectory}hymns-audio/`;

export async function getHymnStreamUrl(videoId: string): Promise<string> {
  const sourceUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  const response = await fetch(`${BACKEND}/api/stream-url?url=${encodeURIComponent(sourceUrl)}&type=video`);
  const body = await response.json() as { streamUrl?: unknown; error?: unknown };
  if (!response.ok || typeof body.streamUrl !== 'string') throw new Error(typeof body.error === 'string' ? body.error : 'تعذر تشغيل الترنيمة');
  return body.streamUrl;
}

async function ensureDirectory(directory: string): Promise<void> {
  const info = await FileSystem.getInfoAsync(directory);
  if (!info.exists) await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
}

export async function downloadHymn(video: HymnVideo, type: 'video' | 'audio', onProgress?: (progress: number) => void): Promise<string> {
  const directory = type === 'video' ? VIDEO_DIR : AUDIO_DIR;
  const extension = type === 'video' ? 'mp4' : 'mp3';
  await ensureDirectory(directory);
  const localUri = `${directory}${video.videoId}.${extension}`;
  const sourceUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}`;
  const remoteUrl = `${BACKEND}/api/download?url=${encodeURIComponent(sourceUrl)}&type=${type}`;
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

export async function isHymnDownloaded(videoId: string, type: 'video' | 'audio'): Promise<boolean> {
  const directory = type === 'video' ? VIDEO_DIR : AUDIO_DIR;
  const extension = type === 'video' ? 'mp4' : 'mp3';
  const info = await FileSystem.getInfoAsync(`${directory}${videoId}.${extension}`);
  return info.exists;
}
