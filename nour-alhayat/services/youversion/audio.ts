import * as FileSystem from 'expo-file-system/legacy';
import { BibleAudioMeta } from '@/types/bibleAudio';

const API_KEY = process.env.EXPO_PUBLIC_YOUVERSION_APP_KEY;
const BIBLE_ID = process.env.EXPO_PUBLIC_YOUVERSION_BIBLE_ID ?? '13';
const CONFIGURED_AUDIO_ID = process.env.EXPO_PUBLIC_YOUVERSION_AUDIO_BIBLE_ID;
const BASE_URL = 'https://api.youversion.com/v1';
const AUDIO_DIR = `${FileSystem.documentDirectory ?? ''}bible-audio/`;

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

async function fetchJson(url: string): Promise<unknown> {
  if (!API_KEY) throw new Error('لم يتم ضبط EXPO_PUBLIC_YOUVERSION_APP_KEY');
  const response = await fetch(url, { headers: { 'x-yvp-app-key': API_KEY, Accept: 'application/json' } });
  if (!response.ok) throw new Error(`تعذر الوصول إلى صوت YouVersion (${response.status})`);
  return response.json();
}

async function ensureDir(path: string): Promise<void> {
  if (!FileSystem.documentDirectory) throw new Error('مساحة تخزين التطبيق غير متاحة');
  const info = await FileSystem.getInfoAsync(path);
  if (!info.exists) await FileSystem.makeDirectoryAsync(path, { intermediates: true });
}

async function getAudioBibleId(): Promise<string> {
  if (CONFIGURED_AUDIO_ID) return CONFIGURED_AUDIO_ID;
  const query = new URLSearchParams({ bible_id: BIBLE_ID, page_size: '1' });
  query.append('language_ranges[]', 'ar');
  query.append('language_ranges[]', 'en');
  const response = await fetchJson(`${BASE_URL}/audio-bibles?${query.toString()}`);
  if (!isRecord(response) || !Array.isArray(response.data) || response.data.length === 0) {
    throw new Error('لا يوجد إصدار صوتي متاح لهذه النسخة');
  }
  const first = response.data[0];
  if (!isRecord(first) || !asString(first.id)) throw new Error('استجابة الصوت غير صالحة');
  return asString(first.id) as string;
}

async function getPlaybackSource(bookId: string, chapter: number): Promise<{ url: string; durationMs: number }> {
  if (BIBLE_ID === '13') {
    const pageUrl = `https://www.bible.com/ar/audio-bible/13/${encodeURIComponent(bookId)}.${chapter}.AVD`;
    const response = await fetch(pageUrl, { headers: { Accept: 'text/html' } });
    if (!response.ok) throw new Error(`تعذر الوصول إلى صوت فانديك (${response.status})`);
    const html = await response.text();
    const match = html.match(/https:\/\/audio-bible-cdn\.youversionapi\.com\/[^"'\\\s]+\.mp3(?:\?[^"'\\\s]+)?/);
    if (!match) throw new Error('رابط صوت فانديك غير متاح لهذا الإصحاح');
    return { url: match[0].replace(/\\u0026/g, '&'), durationMs: 0 };
  }
  const audioBibleId = await getAudioBibleId();
  const response = await fetchJson(`${BASE_URL}/audio-bibles/${encodeURIComponent(audioBibleId)}/books/${encodeURIComponent(bookId)}/chapters/${chapter}`);
  if (!isRecord(response) || !Array.isArray(response.playback_sources)) throw new Error('لا يوجد صوت لهذا الإصحاح');
  const source = response.playback_sources.find((item) => isRecord(item) && item.format === 'mp3');
  if (!isRecord(source) || !asString(source.url)) throw new Error('رابط الصوت غير متاح');
  return { url: asString(source.url) as string, durationMs: asNumber(response.duration_ms) ?? 0 };
}

export async function getOnlineAudioUrl(bookId: string, chapter: number): Promise<string> {
  return (await getPlaybackSource(bookId, chapter)).url;
}

export async function getLocalAudioPath(bookId: string, chapter: number): Promise<string> {
  return `${AUDIO_DIR}${bookId}/${chapter}.mp3`;
}

export async function isAudioCached(bookId: string, chapter: number): Promise<boolean> {
  if (process.env.EXPO_OS === 'web') return false;
  const path = await getLocalAudioPath(bookId, chapter);
  const info = await FileSystem.getInfoAsync(path);
  return info.exists && (info.size ?? 0) > 1024;
}

export async function getCachedAudioChapters(bookId: string): Promise<number[]> {
  if (!FileSystem.documentDirectory) return [];
  const dir = `${AUDIO_DIR}${bookId}/`;
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) return [];
  const files = await FileSystem.readDirectoryAsync(dir);
  return files
    .filter((file) => file.endsWith('.mp3'))
    .map((file) => Number.parseInt(file.replace('.mp3', ''), 10))
    .filter(Number.isFinite);
}

export async function downloadAudio(
  bookId: string,
  chapter: number,
  onProgress?: (progress: number) => void,
): Promise<string> {
  if (process.env.EXPO_OS === 'web') return getOnlineAudioUrl(bookId, chapter);
  const dir = `${AUDIO_DIR}${bookId}/`;
  await ensureDir(dir);
  const localUri = await getLocalAudioPath(bookId, chapter);
  const { url } = await getPlaybackSource(bookId, chapter);
  const download = FileSystem.createDownloadResumable(url, localUri, {}, (progress) => {
    if (progress.totalBytesExpectedToWrite > 0) {
      onProgress?.(progress.totalBytesWritten / progress.totalBytesExpectedToWrite);
    }
  });
  const result = await download.downloadAsync();
  if (!result || result.status !== 200) {
    await FileSystem.deleteAsync(localUri, { idempotent: true });
    throw new Error('فشل تحميل الصوت');
  }
  return localUri;
}

export async function getCachedAudioMeta(bookId: string, chapter: number): Promise<BibleAudioMeta | null> {
  if (!(await isAudioCached(bookId, chapter))) return null;
  return {
    bookId,
    chapter,
    localUri: await getLocalAudioPath(bookId, chapter),
    downloadedAt: 0,
    durationMs: 0,
  };
}
