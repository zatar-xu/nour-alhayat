import AsyncStorage from '@react-native-async-storage/async-storage';
import { HymnLyrics, LyricLine, LyricWord } from '@/types/lyrics';

const API = 'https://lrclib.net/api';
const CACHE_PREFIX = '@nour/hymns/lyrics-v1:';

type LrclibRecord = {
  instrumental?: boolean;
  hasWordSync?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
  lyricsfile?: string | null;
};

type LyricsOvhRecord = { lyrics?: string };

function unquote(value: string): string {
  const trimmed = value.trim();
  if ((trimmed.startsWith("'") && trimmed.endsWith("'")) || (trimmed.startsWith('"') && trimmed.endsWith('"'))) return trimmed.slice(1, -1);
  return trimmed;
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
    const wordBlocks = wordsPart.split(/\n(?=\s{10}-\s+text:)/).filter((word) => /^\s{10}-\s+text:/.test(word));
    for (const wordBlock of wordBlocks) {
      const wordText = wordBlock.match(/^\s{10}-\s+text:\s*(.*)$/m)?.[1];
      const wordStart = numberFrom(wordBlock.match(/^\s{12}start_ms:\s*([\d.]+)/m)?.[1]);
      const wordEnd = numberFrom(wordBlock.match(/^\s{12}end_ms:\s*([\d.]+)/m)?.[1]);
      if (wordText !== undefined && wordStart !== null && wordEnd !== null) words.push({ text: unquote(wordText), startMs: wordStart, endMs: wordEnd });
    }
    lines.push({ text: unquote(textMatch[1]), startMs: start, endMs: end ?? start, words: words.length ? words : undefined });
  }
  return lines.sort((a, b) => a.startMs - b.startMs);
}

function parseLrc(raw: string): LyricLine[] {
  const entries: { text: string; startMs: number; words?: LyricWord[] }[] = [];
  for (const row of raw.split(/\r?\n/)) {
    const match = row.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
    if (!match) continue;
    const startMs = (Number(match[1]) * 60 + Number(match[2])) * 1000;
    const wordMatches = [...match[3].matchAll(/<(?:(\d+):)?(\d+(?:\.\d+)?)>([^<]*)/g)];
    if (wordMatches.length) {
      const words: LyricWord[] = wordMatches.map((word, index) => {
        const wordStart = ((Number(word[1] ?? 0) * 60) + Number(word[2])) * 1000;
        const next = wordMatches[index + 1];
        const wordEnd = next ? ((Number(next[1] ?? 0) * 60) + Number(next[2])) * 1000 : wordStart + 800;
        return { text: word[3], startMs: wordStart, endMs: wordEnd };
      }).filter((word) => word.text.trim());
      entries.push({ text: words.map((word) => word.text).join(' ').trim(), startMs });
      entries[entries.length - 1].words = words;
    } else {
      entries.push({ text: match[3].trim(), startMs });
    }
  }
  return entries.filter((entry) => entry.text).map((entry, index) => ({ ...entry, endMs: entries[index + 1]?.startMs ?? entry.startMs + 5000 }));
}

function normalizeRecord(record: LrclibRecord, source: HymnLyrics['source']): HymnLyrics {
  const fileLines = record.lyricsfile ? parseLyricsfile(record.lyricsfile) : [];
  const lines = fileLines.length ? fileLines : parseLrc(record.syncedLyrics ?? '');
  const wordSynced = Boolean(record.hasWordSync && fileLines.some((line) => line.words?.length));
  return { source, synced: lines.length > 0, wordSynced, instrumental: Boolean(record.instrumental), lines, plainLyrics: record.plainLyrics ?? undefined };
}

async function fetchJson(url: string): Promise<LrclibRecord | null> {
  const response = await fetch(url);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`lyrics request failed: ${response.status}`);
  return response.json() as Promise<LrclibRecord>;
}

async function fetchSearch(url: string): Promise<LrclibRecord | null> {
  const response = await fetch(url);
  if (!response.ok) return null;
  const value = await response.json() as unknown;
  return Array.isArray(value) ? (value[0] as LrclibRecord | undefined) ?? null : null;
}

async function fetchPlainFallback(title: string, artist: string): Promise<HymnLyrics | null> {
  const response = await fetch(`https://api.lyrics.ovh/v1/${artist}/${title}`).catch(() => null);
  if (!response?.ok) return null;
  const value = await response.json() as LyricsOvhRecord;
  if (!value.lyrics?.trim()) return null;
  return { source: 'lyrics.ovh', synced: false, wordSynced: false, instrumental: false, lines: [], plainLyrics: value.lyrics.trim() };
}

export async function getHymnLyrics(input: { videoId: string; title: string; artist?: string; durationSeconds?: number }): Promise<HymnLyrics | null> {
  const cacheKey = `${CACHE_PREFIX}${input.videoId}`;
  const cached = await AsyncStorage.getItem(cacheKey);
  if (cached) {
    try { return { ...(JSON.parse(cached) as HymnLyrics), source: 'cache' }; } catch { await AsyncStorage.removeItem(cacheKey); }
  }
  const title = encodeURIComponent(input.title.replace(/\[[^\]]+\]|\([^)]*(official|lyrics|video)[^)]*\)/gi, '').trim());
  const artist = encodeURIComponent(input.artist?.trim() || 'Christian Hymn');
  const duration = input.durationSeconds && input.durationSeconds > 0 ? `&duration=${Math.round(input.durationSeconds)}` : '';
  const exact = await fetchJson(`${API}/get?track_name=${title}&artist_name=${artist}${duration}`).catch(() => null);
  const record = exact ?? await fetchSearch(`${API}/search?q=${title}`).catch(() => null);
  if (!record) return fetchPlainFallback(title, artist);
  const lyrics = normalizeRecord(record, 'lrclib');
  await AsyncStorage.setItem(cacheKey, JSON.stringify(lyrics));
  return lyrics;
}
