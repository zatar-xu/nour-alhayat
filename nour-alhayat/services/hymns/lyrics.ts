import AsyncStorage from '@react-native-async-storage/async-storage';
import { HymnLyrics, LyricLine, LyricWord } from '@/types/lyrics';
import { recordHymnLyrics } from '@/services/storage/hymnManifestStore';

const LRCLIB_API = 'https://lrclib.net/api';
const LYRICS_API = 'https://api.lyrics.ovh/v1';
const BACKEND = (process.env.EXPO_PUBLIC_HYMNS_API_URL || '').replace(/\/$/, '');
const CACHE_PREFIX = '@nour/hymns/lyrics-v2:';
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

function unquote(value: string): string {
  const trimmed = value.trim();
  return (trimmed.startsWith("'") && trimmed.endsWith("'")) || (trimmed.startsWith('"') && trimmed.endsWith('"')) ? trimmed.slice(1, -1) : trimmed;
}

function numberFrom(value: string | undefined): number | null {
  if (!value) return null;
  const number = Number(value.trim());
  return Number.isFinite(number) ? number : null;
}

function parseLyricsfile(raw: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const blocks = raw.split(/\n(?=\s{6}-\s+text:)/).filter((block) => /^\s{6}-\s+text:/.test(block));
  for (const block of blocks) {
    const textMatch = block.match(/^\s{6}-\s+text:\s*(.*)$/m);
    const start = numberFrom(block.match(/^\s{8}start_ms:\s*([\d.]+)/m)?.[1]);
    const end = numberFrom(block.match(/^\s{8}end_ms:\s*([\d.]+)/m)?.[1]);
    if (!textMatch || start === null) continue;
    const words: LyricWord[] = [];
    const wordsPart = block.split(/\n\s{8}words:\s*\n/)[1] ?? '';
    for (const wordBlock of wordsPart.split(/\n(?=\s{10}-\s+text:)/).filter((word) => /^\s{10}-\s+text:/.test(word))) {
      const text = wordBlock.match(/^\s{10}-\s+text:\s*(.*)$/m)?.[1];
      const wordStart = numberFrom(wordBlock.match(/^\s{12}start_ms:\s*([\d.]+)/m)?.[1]);
      const wordEnd = numberFrom(wordBlock.match(/^\s{12}end_ms:\s*([\d.]+)/m)?.[1]);
      if (text !== undefined && wordStart !== null && wordEnd !== null) words.push({ text: unquote(text), startMs: wordStart, endMs: wordEnd });
    }
    lines.push({ text: unquote(textMatch[1]), startMs: start, endMs: end ?? start + 5000, words: words.length ? words : undefined });
  }
  return lines.sort((a, b) => a.startMs - b.startMs);
}

export function parseLrc(raw: string): LyricLine[] {
  const entries: LyricLine[] = [];
  for (const row of raw.split(/\r?\n/)) {
    const match = row.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
    if (!match) continue;
    const startMs = (Number(match[1]) * 60 + Number(match[2])) * 1000;
    const wordMatches = [...match[3].matchAll(/<(?:(\d+):)?(\d+(?:\.\d+)?)>([^<]*)/g)];
    const words = wordMatches.map((word, index) => {
      const wordStart = ((Number(word[1] ?? 0) * 60) + Number(word[2])) * 1000;
      const next = wordMatches[index + 1];
      const wordEnd = next ? ((Number(next[1] ?? 0) * 60) + Number(next[2])) * 1000 : wordStart + 800;
      return { text: word[3].trim(), startMs: wordStart, endMs: wordEnd };
    }).filter((word) => word.text);
    const text = (words.length ? words.map((word) => word.text).join(' ') : match[3]).trim();
    if (text) entries.push({ text, startMs, endMs: startMs + 5000, words: words.length ? words : undefined });
  }
  return entries.map((line, index) => ({ ...line, endMs: entries[index + 1]?.startMs ?? line.endMs }));
}

function normalizeRecord(record: LrclibRecord, source: 'lrclib'): HymnLyrics {
  const fileLines = record.lyricsfile ? parseLyricsfile(record.lyricsfile) : [];
  const lines = fileLines.length ? fileLines : parseLrc(record.syncedLyrics ?? '');
  return { source, synced: lines.length > 0, wordSynced: Boolean(record.hasWordSync && fileLines.some((line) => line.words?.length)), instrumental: Boolean(record.instrumental), lines, plainLyrics: record.plainLyrics?.trim() || lines.map((line) => line.text).join('\n') || undefined };
}

function plainLyrics(source: 'lyrics.ovh' | 'ai', text: string): HymnLyrics | null {
  const value = text.trim();
  return value.length > 20 ? { source, synced: false, wordSynced: false, instrumental: false, lines: [], plainLyrics: value } : null;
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

async function fetchYoutubeCaptions(videoId: string): Promise<HymnLyrics | null> {
  if (!BACKEND) return null;
  const response = await fetchWithTimeout(`${BACKEND}/api/lyrics?videoId=${encodeURIComponent(videoId)}`, undefined, 6000).catch(() => null);
  if (!response?.ok) return null;
  const body = await response.json() as unknown;
  return isUsableLyrics(body) ? { ...body, source: 'youtube', synced: true } : null;
}

async function fetchLocalWhisper(videoId: string): Promise<HymnLyrics | null> {
  if (!BACKEND) return null;
  const response = await fetchWithTimeout(`${BACKEND}/api/lyrics/transcribe?videoId=${encodeURIComponent(videoId)}`, undefined, 90_000).catch(() => null);
  if (!response?.ok) return null;
  const body = await response.json() as unknown;
  return isUsableLyrics(body) ? { ...body, source: 'whisper' } : null;
}

function score(candidate: Candidate): number {
  const { lyrics } = candidate;
  return candidate.priority + (lyrics.synced ? 100 : 0) + (lyrics.wordSynced ? 40 : 0) + Math.min(40, (lyrics.lines.length || lyrics.plainLyrics?.length || 0) / 20);
}

export function normalizeHymnTitle(title: string): string {
  return title.replace(/\[[^\]]+\]|\([^)]*(official|lyrics|video|ترنيمة)[^)]*\)/gi, '').trim();
}

async function loadHymnLyrics(input: { videoId: string; title: string; artist?: string; durationSeconds?: number }, transcribe: boolean): Promise<HymnLyrics | null> {
  const cacheKey = `${CACHE_PREFIX}${input.videoId}`;
  const cached = await AsyncStorage.getItem(cacheKey);
  if (cached) {
    try {
      const value = JSON.parse(cached) as unknown;
      if (isUsableLyrics(value) && (!transcribe || value.synced)) return { ...value, source: 'cache' };
    } catch { await AsyncStorage.removeItem(cacheKey); }
  }
  const title = normalizeHymnTitle(input.title);
  const artist = input.artist?.trim() || 'Christian Hymn';
  const results = await Promise.allSettled([
    fetchLrclib(title, artist, input.durationSeconds).then((lyrics) => lyrics && ({ lyrics, priority: 60 })),
    fetchLyricsOvh(title, artist).then((lyrics) => lyrics && ({ lyrics, priority: 30 })),
    fetchYoutubeCaptions(input.videoId).then((lyrics) => lyrics && ({ lyrics, priority: 80 })),
  ]);
  const candidates = results.flatMap((result) => result.status === 'fulfilled' && result.value ? [result.value] : []);
  const current = candidates.sort((a, b) => score(b) - score(a))[0];
  if (transcribe && (!current || !current.lyrics.synced)) {
    const whisper = await fetchLocalWhisper(input.videoId);
    if (whisper) candidates.push({ lyrics: whisper, priority: 75 });
  }
  const best = candidates.sort((a, b) => score(b) - score(a))[0]?.lyrics ?? null;
  if (best) {
    await AsyncStorage.setItem(cacheKey, JSON.stringify(best));
    await recordHymnLyrics(input.videoId, best);
  }
  return best;
}

export async function getHymnLyrics(input: { videoId: string; title: string; artist?: string; durationSeconds?: number }, options: { transcribe?: boolean } = {}): Promise<HymnLyrics | null> {
  const transcribe = options.transcribe === true;
  const requestKey = `${input.videoId}:${transcribe ? 'transcribe' : 'index'}`;
  const blockedUntil = noResultUntil.get(requestKey) ?? 0;
  if (blockedUntil > Date.now()) return null;
  const existing = lyricsInFlight.get(requestKey);
  if (existing) return existing;
  const request = new Promise<HymnLyrics | null>((resolve) => {
    const timer = setTimeout(() => resolve(null), LYRICS_REQUEST_TIMEOUT_MS);
    void loadHymnLyrics(input, transcribe).then(resolve, () => resolve(null)).finally(() => clearTimeout(timer));
  }).then((result) => {
    if (!result) noResultUntil.set(requestKey, Date.now() + NO_RESULT_TTL_MS);
    return result;
  }).finally(() => lyricsInFlight.delete(requestKey));
  lyricsInFlight.set(requestKey, request);
  return request;
}
