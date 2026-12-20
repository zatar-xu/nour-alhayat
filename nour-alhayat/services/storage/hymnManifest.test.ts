import { emptyHymnManifest, planHymnEvictions, upsertHymnAsset, upsertHymnLyrics, validateHymnManifest } from './hymnManifest';

const assert = (value: boolean): void => { if (!value) throw new Error('hymn manifest assertion failed'); };
const asset = (kind: 'audio' | 'video', sizeBytes: number, lastAccessedAt: number) => ({ kind, uri: `file:///data/hymns-${kind}/${kind}.mp3`, sizeBytes, createdAt: 1, lastAccessedAt });
let manifest = emptyHymnManifest();
manifest = upsertHymnAsset(manifest, { videoId: 'hymn-1', title: 'Test', asset: asset('audio', 3000, 1) });
manifest = upsertHymnAsset(manifest, { videoId: 'hymn-1', title: 'Test', asset: asset('video', 5000, 2) });
assert(manifest.entries[0].assets.length === 2);
assert(planHymnEvictions(manifest, 0).map((item) => item.kind).join(',') === 'audio,video');
assert(planHymnEvictions(manifest, 7000).map((item) => item.kind).join(',') === 'audio');
const withLyrics = upsertHymnLyrics(manifest, 'unknown', { source: 'cache', synced: false, wordSynced: false, instrumental: false, lines: [{ text: 'حمد', startMs: 0, endMs: 1000 }] });
assert(withLyrics.entries[0].lyrics?.lineCount === 1 && withLyrics.entries[0].assets.length === 0);
assert(validateHymnManifest({ version: 1, entries: [{ videoId: '../bad', assets: [], updatedAt: 1 }] }).entries.length === 0);
assert(validateHymnManifest({ version: 1, entries: [{ videoId: 'good', assets: [], lyrics: { source: 'invalid', lineCount: 1, wordSynced: false, synced: false, updatedAt: 1 }, updatedAt: 1 }] }).entries.length === 0);
