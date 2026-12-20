const assert = require('assert/strict');
const { parseLrc, parseElrc, parseTtml, alignWordsToIntervals } = require('./hymnsearch/syncParsers');
const { isSafePublicUrl } = require('./hymnsearch/urlSafety');
const { createLrclibProvider, createDuckDuckGoProvider } = require('./hymnsearch/providerRegistry');

const fakeResponse = (body, contentType = 'application/json', status = 200) => ({ ok: status >= 200 && status < 300, status, headers: new Map(), json: async () => body, text: async () => body, contentType });
assert.equal(parseLrc('[00:01.20]alpha\n[00:03.00]beta')[0].start, 1.2);
assert.equal(parseElrc('[00:01.00]<00:01.00>al<00:01.50>pha')[0].words.length, 2);
assert.equal(parseTtml('<tt><p begin="00:01.000" end="00:02.000">Amen</p></tt>')[0].text, 'Amen');
assert.equal(alignWordsToIntervals(['a'], [{ start: 1, end: 2 }])[0].end, 2);
assert.equal(isSafePublicUrl('https://lrclib.net/api/search', ['lrclib.net']), true);
assert.equal(isSafePublicUrl('http://127.0.0.1:3000/internal'), false);
const lrclib = createLrclibProvider(async () => fakeResponse([{ id: 1, trackName: 'Amen', artistName: 'Choir', plainLyrics: 'Amen' }]));
lrclib.search('Amen').then((results) => { assert.equal(results[0].title, 'Amen'); const ddg = createDuckDuckGoProvider(async () => fakeResponse('<a class="result__a" href="https://example.com/hymn">Hymn</a>', 'text/html')); return ddg.search('Amen'); }).then((results) => { assert.equal(results[0].title, 'Hymn'); console.log('hymnsearch integration fixtures passed'); }).catch((error) => { console.error(error); process.exitCode = 1; });
