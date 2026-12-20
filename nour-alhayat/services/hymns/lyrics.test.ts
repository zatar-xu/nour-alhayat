const assert = { equal(actual: unknown, expected: unknown): void { if (actual !== expected) throw new Error(`expected ${String(expected)}, got ${String(actual)}`); } };
import { normalizeHymnTitle, parseLrc } from './lyricsParser';

assert.equal(normalizeHymnTitle('ترنيمة [HD] (Official Lyrics)'), 'ترنيمة');
const lines = parseLrc('[00:01.50] <00:01.50>نور <00:02.25>الحياة\n[00:03.00] آمين');
assert.equal(lines.length, 2);
assert.equal(lines[0].text, 'نور الحياة');
assert.equal(lines[0].words?.[1].startMs, 2250);
assert.equal(lines[0].endMs, 3000);
console.log('lyrics pure tests passed');
