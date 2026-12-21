import type { LyricLine, LyricWord } from '@/types/lyrics';

function unquote(value: string): string {
  const trimmed = value.trim();
  return (trimmed.startsWith("'") && trimmed.endsWith("'")) || (trimmed.startsWith('"') && trimmed.endsWith('"')) ? trimmed.slice(1, -1) : trimmed;
}

function numberFrom(value: string | undefined): number | null {
  if (!value) return null;
  const number = Number(value.trim());
  return Number.isFinite(number) ? number : null;
}

/** Normalize common caption noise without changing Arabic spelling. */
export function normalizeLyricText(value: string): string {
  return value
    .normalize('NFC')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(?:amp|nbsp);/gi, ' ')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/[ى]/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseLyricsfile(raw: string): LyricLine[] {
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
    const text = normalizeLyricText(words.length ? words.map((word) => word.text).join(' ') : match[3]);
    if (text) entries.push({ text, startMs, endMs: startMs + 5000, words: words.length ? words : undefined });
  }
  return entries.map((line, index) => ({ ...line, endMs: entries[index + 1]?.startMs ?? line.endMs }));
}

export function normalizeHymnTitle(title: string): string {
  return title.replace(/\[[^\]]+\]|\([^)]*(official|lyrics|video|ترنيمة)[^)]*\)/gi, '').trim();
}
