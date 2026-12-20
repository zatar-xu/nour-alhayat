const assert = require('assert/strict');
const { normalizeArabic, normalizeText, detectLanguage } = require('./hymnsearch/normalization');
const { expandQuery } = require('./hymnsearch/queryExpansion');
const { deduplicate } = require('./hymnsearch/deduplicator');
const { rankResults } = require('./hymnsearch/ranker');
const { ProviderRegistry } = require('./hymnsearch/providerRegistry');

assert.equal(normalizeArabic('أَجيوس ـ ثيؤس'), 'اجيوس ثيوس');
assert.equal(detectLanguage('أجيوس ثيؤس'), 'ar');
assert.equal(detectLanguage('Ⲁⲅⲓⲟⲥ'), 'cop');
assert.ok(expandQuery('أجيوس').length >= 2);
assert.equal(normalizeText('  Hello, WORLD! '), 'hello world');
const duplicate = deduplicate([{ id: 'x', title: 'A' }, { id: 'x', title: 'A' }, { id: 'y', title: 'B' }]);
assert.equal(duplicate.length, 2);
assert.equal(rankResults('Amazing hymn', [{ title: 'Amazing hymn', source: { provider: 'fixture' } }])[0].confidence > 0.7, true);

(async () => {
  const registry = new ProviderRegistry({ metadataCacheDir: '/path/that/does/not/exist' });
  registry.register({ id: 'fixture', async search(q) { return [{ id: q, title: q, source: { provider: 'fixture', url: 'https://example.test/hymn' } }]; } });
  const result = await registry.search('Agios');
  assert.equal(result.results.length, 1);
  assert.equal(result.providers[0].ok, true);
  console.log('hymnsearch engine tests passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
