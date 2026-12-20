function timeToSeconds(value) {
  const parts = String(value).trim().split(':').map(Number);
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return NaN;
}

function parseLrc(input) {
  const lines = [];
  for (const raw of String(input || '').split(/\r?\n/)) {
    const matches = [...raw.matchAll(/\[(\d{1,2}:\d{2}(?:\.\d{1,3})?)\]/g)];
    const text = raw.replace(/\[[^\]]+\]/g, '').trim();
    for (const match of matches) {
      const start = timeToSeconds(match[1]);
      if (Number.isFinite(start) && text) lines.push({ start, end: null, text, words: [] });
    }
  }
  lines.sort((a, b) => a.start - b.start);
  return lines.map((line, index) => ({ ...line, end: lines[index + 1]?.start ?? null }));
}

function parseElrc(input) {
  const parsed = [];
  for (const raw of String(input || '').split(/\r?\n/)) {
    const tags = [...raw.matchAll(/<([\d:.]+)>([^<]*)/g)];
    if (!tags.length) { parsed.push(...parseLrc(raw)); continue; }
    const words = tags.map((tag) => ({ start: timeToSeconds(tag[1]), text: tag[2] })).filter((word) => Number.isFinite(word.start) && word.text);
    if (words.length) parsed.push({ start: words[0].start, end: null, text: words.map((word) => word.text).join(''), words });
  }
  parsed.sort((a, b) => a.start - b.start);
  return parsed.map((line, index) => ({ ...line, end: parsed[index + 1]?.start ?? null }));
}

function parseTtml(input) {
  const lines = [];
  const xml = String(input || '');
  for (const match of xml.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/gi)) {
    const attrs = match[1];
    const begin = attrs.match(/(?:begin|start)=["']([^"']+)["']/i)?.[1];
    const end = attrs.match(/end=["']([^"']+)["']/i)?.[1];
    const text = match[2].replace(/<br\s*\/?\s*>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
    const start = timeToSeconds(begin || '');
    if (Number.isFinite(start) && text) lines.push({ start, end: Number.isFinite(timeToSeconds(end || '')) ? timeToSeconds(end) : null, text, words: [] });
  }
  return lines;
}

function parseSynchronizedLyrics(input, format = 'auto') {
  const value = String(input || '');
  const selected = format === 'auto' ? (/<p\b/i.test(value) ? 'ttml' : /<\d{1,2}:\d{2}/.test(value) ? 'elrc' : 'lrc') : format.toLowerCase();
  const lines = selected === 'ttml' ? parseTtml(value) : selected === 'elrc' ? parseElrc(value) : parseLrc(value);
  return { format: selected, synced: lines.length > 0, wordSynced: lines.some((line) => line.words?.length), lines, plainLyrics: lines.map((line) => line.text).join('\n') };
}

function alignWordsToIntervals(words, intervals) {
  if (!Array.isArray(words) || !Array.isArray(intervals) || words.length !== intervals.length) return [];
  return words.map((text, index) => ({ text: String(text), start: Number(intervals[index].start), end: Number(intervals[index].end) })).filter((word) => Number.isFinite(word.start) && Number.isFinite(word.end));
}

module.exports = { timeToSeconds, parseLrc, parseElrc, parseTtml, parseSynchronizedLyrics, alignWordsToIntervals };
