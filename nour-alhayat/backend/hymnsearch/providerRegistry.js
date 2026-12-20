const fs = require('fs');
const path = require('path');
const { canonicalUrl } = require('./deduplicator');
const { detectLanguage, normalizeText } = require('./normalization');
const { rankResults } = require('./ranker');
const { deduplicate } = require('./deduplicator');

class ProviderRegistry {
  constructor({ metadataCacheDir, fetchImpl = fetch } = {}) {
    this.metadataCacheDir = metadataCacheDir;
    this.fetch = fetchImpl;
    this.providers = new Map();
  }
  register(provider) { if (!provider?.id || typeof provider.search !== 'function') throw new Error('Invalid lyrics provider'); this.providers.set(provider.id, provider); return provider; }
  async search(query, options = {}) {
    const selected = options.providers?.length ? options.providers.map((id) => this.providers.get(id)).filter(Boolean) : [...this.providers.values()];
    const settled = await Promise.allSettled(selected.map((provider) => provider.search(query, options)));
    const results = settled.flatMap((item) => item.status === 'fulfilled' ? item.value : []);
    return { results: rankResults(query, deduplicate(results)), providers: settled.map((item, index) => ({ provider: selected[index].id, ok: item.status === 'fulfilled', error: item.status === 'rejected' ? item.reason?.message : undefined })) };
  }
  async health() { return Promise.all([...this.providers.values()].map(async (provider) => ({ provider: provider.id, ...(await (provider.health?.() || { ok: true })) }))); }
}

function createCachedLyricsProvider(metadataCacheDir) {
  return { id: 'local-cache', async search(query) {
    const results = [];
    let files = [];
    try { files = await fs.promises.readdir(metadataCacheDir); } catch { return results; }
    for (const file of files.filter((name) => name.startsWith('captions-') && name.endsWith('.json'))) {
      try {
        const value = JSON.parse(await fs.promises.readFile(path.join(metadataCacheDir, file), 'utf8'));
        const plainLyrics = value.plainLyrics || value.lines?.map((line) => line.text).join(' ') || '';
        if (!normalizeText(plainLyrics).includes(normalizeText(query))) continue;
        const videoId = file.slice('captions-'.length, -'.json'.length);
        results.push({ id: `youtube-caption:${videoId}`, title: `Cached hymn ${videoId}`, language: detectLanguage(plainLyrics), lyrics: value, synchronized: Boolean(value.synced), source: { provider: 'local-cache', url: `https://www.youtube.com/watch?v=${videoId}`, attribution: 'YouTube captions cache' }, plainLyrics });
      } catch { /* ignore one corrupt cache entry */ }
    }
    return results;
  }, async health() { return { ok: true, mode: 'disk-cache' }; } };
}

function createBraveProvider(apiKey, fetchImpl = fetch) {
  return { id: 'brave-search', async search(query, options = {}) {
    if (!apiKey) return [];
    const response = await fetchImpl(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${Math.min(20, options.limit || 10)}`, { headers: { 'X-Subscription-Token': apiKey, Accept: 'application/json' }, signal: AbortSignal.timeout(options.timeoutMs || 8000) });
    if (!response.ok) throw new Error(`Brave Search HTTP ${response.status}`);
    const body = await response.json();
    return (body.web?.results || []).map((item) => ({ id: `brave:${canonicalUrl(item.url)}`, title: item.title || item.url, description: item.description || '', language: detectLanguage(`${item.title} ${item.description}`), synchronized: false, source: { provider: 'brave-search', url: item.url, attribution: 'Brave Search' } }));
  }, async health() { return { ok: Boolean(apiKey), configured: Boolean(apiKey) }; } };
}

module.exports = { ProviderRegistry, createCachedLyricsProvider, createBraveProvider };
