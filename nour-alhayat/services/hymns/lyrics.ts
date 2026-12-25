import AsyncStorage from '@react-native-async-storage/async-storage';
import { HymnLyrics } from '@/types/lyrics';
import { recordHymnLyrics } from '@/services/storage/hymnManifestStore';
import { normalizeHymnTitle, normalizeLyricText, parseLyricsfile, parseLrc } from './lyricsParser';
export { normalizeHymnTitle, parseLrc } from './lyricsParser';

const LRCLIB_API = 'https://lrclib.net/api';
const LYRICS_API = 'https://api.lyrics.ovh/v1';
const configuredBackend = process.env.EXPO_PUBLIC_HYMNS_API_URL?.replace(/\/$/, '');
const BACKEND = (configuredBackend === 'https://nour-alhayat-production.up.railway.app' ? 'https://nour-alhayat-backend-production.up.railway.app' : configuredBackend || 'https://nour-alhayat-backend-production.up.railway.app');
const CACHE_PREFIX = '@nour/hymns/lyrics-v3:';
const NO_RESULT_TTL_MS = 15_000;
const LYRICS_REQUEST_TIMEOUT_MS = 35_000;
const lyricsInFlight = new Map<string, Promise<HymnLyrics | null>>();
const noResultUntil = new Map<string, number>();

type LrclibRecord = { instrumental?: boolean; hasWordSync?: boolean; plainLyrics?: string | null; syncedLyrics?: string | null; lyricsfile?: string | null };
type PlainRecord = { lyrics?: string };

type Candidate = { lyrics: HymnLyrics; priority: number };

function isUsableLyrics(value: unknown): value is HymnLyrics {
  if (!value || typeof value !== 'object') return false;
  const lyrics = value as Partial<HymnLyrics>;
  return Array.isArray(lyrics.lines)
    && (lyrics.lines.length > 0 || typeof lyrics.plainLyrics === 'string' && lyrics.plainLyrics.trim().length > 20)
    && typeof lyrics.synced === 'boolean'
    && typeof lyrics.wordSynced === 'boolean'
    && typeof lyrics.instrumental === 'boolean';
}

function normalizeRecord(record: LrclibRecord, source: 'lrclib'): HymnLyrics {
  const fileLines = record.lyricsfile ? parseLyricsfile(record.lyricsfile) : [];
  const lines = fileLines.length ? fileLines : parseLrc(record.syncedLyrics ?? '');
  return { source, synced: lines.length > 0, wordSynced: Boolean(record.hasWordSync && fileLines.some((line) => line.words?.length)), instrumental: Boolean(record.instrumental), lines, plainLyrics: record.plainLyrics?.trim() || lines.map((line) => line.text).join('\n') || undefined };
}

function plainLyrics(source: 'lyrics.ovh' | 'ai', text: string): HymnLyrics | null {
  const value = text.trim();
  if (value.length <= 20) return null;
  const chunks = value.split(/\r?\n+/).flatMap((line) => {
    const clean = normalizeLyricText(line);
    return clean.match(/.{1,100}(?:\s+|$)/g)?.map((part) => part.trim()).filter(Boolean) ?? [clean];
  }).filter(Boolean);
  const lines = chunks.map((line, index) => ({ text: line, startMs: index * 5000, endMs: (index + 1) * 5000 }));
  return { source, synced: false, wordSynced: false, instrumental: false, lines, plainLyrics: value };
}

async function fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = 5000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try { return await fetch(url, { ...init, signal: controller.signal }); } finally { clearTimeout(timer); }
}

async function fetchLrclib(title: string, artist: string, duration?: number): Promise<HymnLyrics | null> {
  const query = `track_name=${encodeURIComponent(title)}&artist_name=${encodeURIComponent(artist)}${duration ? `&duration=${Math.round(duration)}` : ''}`;
  const exact = await fetchWithTimeout(`${LRCLIB_API}/get?${query}`).catch(() => null);
  if (exact?.ok) { const record = await exact.json() as LrclibRecord; const result = normalizeRecord(record, 'lrclib'); if (result.lines.length || result.plainLyrics) return result; }
  const search = await fetchWithTimeout(`${LRCLIB_API}/search?q=${encodeURIComponent(`${title} ${artist}`)}`).catch(() => null);
  if (!search?.ok) return null;
  const records = await search.json() as LrclibRecord[];
  for (const record of records.slice(0, 5)) { const result = normalizeRecord(record, 'lrclib'); if (result.lines.length || result.plainLyrics) return result; }
  return null;
}

async function fetchLyricsOvh(title: string, artist: string): Promise<HymnLyrics | null> {
  const response = await fetchWithTimeout(`${LYRICS_API}/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`).catch(() => null);
  if (!response?.ok) return null;
  const body = await response.json() as PlainRecord;
  return body.lyrics ? plainLyrics('lyrics.ovh', body.lyrics) : null;
}

async function fetchYoutubeCaptions(videoId: string, title: string, artist: string): Promise<HymnLyrics | null> {
  if (!BACKEND) return null;
  const query = `videoId=${encodeURIComponent(videoId)}&title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`;
  const response = await fetchWithTimeout(`${BACKEND}/api/lyrics?${query}`, undefined, 35_000).catch(() => null);
  if (!response?.ok) return null;
  const body = await response.json() as unknown;
  return isUsableLyrics(body) ? { ...body, source: 'youtube', synced: true } : null;
}

async function fetchLocalWhisper(videoId: string, title = '', artist = '', sourceLyrics = ''): Promise<HymnLyrics | null> {
  if (!BACKEND) return null;
  const query = `videoId=${encodeURIComponent(videoId)}&title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}&sourceLyrics=${encodeURIComponent(sourceLyrics)}`;
  const response = await fetchWithTimeout(`${BACKEND}/api/lyrics/transcribe?${query}`, undefined, 90_000).catch(() => null);
  if (!response?.ok) return null;
  const body = await response.json() as unknown;
  return isUsableLyrics(body) ? { ...body, source: 'whisper' } : null;
}

/** Aligns provider-supplied text to audio timing; it never creates lyric text. */
export async function alignHymnLyrics(input: { videoId: string; title: string; artist?: string }, source: HymnLyrics): Promise<HymnLyrics | null> {
  if (source.wordSynced || !source.plainLyrics?.trim()) return source;
  const aligned = await fetchLocalWhisper(input.videoId, normalizeHymnTitle(input.title), input.artist?.trim() || 'Christian Hymn', source.plainLyrics);
  if (!aligned?.wordSynced || !aligned.lines.length) return null;
  const cacheKey = `${CACHE_PREFIX}${input.videoId}:aligned`;
  await AsyncStorage.setItem(cacheKey, JSON.stringify(aligned));
  await recordHymnLyrics(input.videoId, aligned);
  return aligned;
}

function score(candidate: Candidate): number {
  const { lyrics } = candidate;
  return candidate.priority + (lyrics.synced ? 100 : 0) + (lyrics.wordSynced ? 40 : 0) + Math.min(40, (lyrics.lines.length || lyrics.plainLyrics?.length || 0) / 20);
}

async function loadHymnLyrics(input: { videoId: string; title: string; artist?: string; durationSeconds?: number }, transcribe: boolean, alignWords: boolean): Promise<HymnLyrics | null> {
  const cacheKey = `${CACHE_PREFIX}${input.videoId}${alignWords ? ':aligned' : ''}`;
  const cached = await AsyncStorage.getItem(cacheKey);
  if (cached) {
    try {
      const value = JSON.parse(cached) as unknown;
      if (isUsableLyrics(value) && (!alignWords || value.wordSynced) && (!transcribe || value.synced)) return { ...value, source: 'cache' };
    } catch { await AsyncStorage.removeItem(cacheKey); }
  }
  const title = normalizeHymnTitle(input.title);
  const artist = input.artist?.trim() || 'Christian Hymn';
  const results = await Promise.allSettled([
    fetchLrclib(title, artist, input.durationSeconds).then((lyrics) => lyrics && ({ lyrics, priority: 60 })),
    fetchLyricsOvh(title, artist).then((lyrics) => lyrics && ({ lyrics, priority: 30 })),
    fetchYoutubeCaptions(input.videoId, title, artist).then((lyrics) => lyrics && ({ lyrics, priority: 80 })),
  ]);
  const candidates = results.flatMap((result) => result.status === 'fulfilled' && result.value ? [result.value] : []);
  const current = candidates.sort((a, b) => score(b) - score(a))[0];
  // The source provider owns the lyric text. Whisper is used only as a timing
  // signal and the backend must return the original source words after it
  // aligns them. It is never accepted as generated lyric text here.
  if (alignWords && current && !current.lyrics.wordSynced && current.lyrics.plainLyrics) {
    const aligned = await fetchLocalWhisper(input.videoId, title, artist, current.lyrics.plainLyrics);
    if (aligned?.wordSynced && aligned.lines.length) {
      await AsyncStorage.setItem(cacheKey, JSON.stringify(aligned));
      await recordHymnLyrics(input.videoId, aligned);
      return aligned;
    }
  }
  if (transcribe && (!current || !current.lyrics.synced)) {
    const whisper = await fetchLocalWhisper(input.videoId, title, artist, current?.lyrics.plainLyrics || '');
    if (whisper) candidates.push({ lyrics: whisper, priority: 75 });
  }
  const best = candidates.sort((a, b) => score(b) - score(a))[0]?.lyrics ?? null;
  if (best) {
    await AsyncStorage.setItem(cacheKey, JSON.stringify(best));
    await recordHymnLyrics(input.videoId, best);
  }
  return best;
}

export async function getHymnLyrics(input: { videoId: string; title: string; artist?: string; durationSeconds?: number }, options: { transcribe?: boolean; alignWords?: boolean } = {}): Promise<HymnLyrics | null> {
  const transcribe = options.transcribe === true;
  const alignWords = options.alignWords === true;
  const requestKey = `${input.videoId}:${transcribe ? 'transcribe' : 'index'}:${alignWords ? 'aligned' : 'source'}`;
  const blockedUntil = noResultUntil.get(requestKey) ?? 0;
  if (blockedUntil > Date.now()) return null;
  const existing = lyricsInFlight.get(requestKey);
  if (existing) return existing;
  const request = new Promise<HymnLyrics | null>((resolve) => {
    const timer = setTimeout(() => resolve(null), LYRICS_REQUEST_TIMEOUT_MS);
    void loadHymnLyrics(input, transcribe, alignWords).then(resolve, () => resolve(null)).finally(() => clearTimeout(timer));
  }).then((result) => {
    if (!result) noResultUntil.set(requestKey, Date.now() + NO_RESULT_TTL_MS);
    return result;
  }).finally(() => lyricsInFlight.delete(requestKey));
  lyricsInFlight.set(requestKey, request);
  return request;
}
