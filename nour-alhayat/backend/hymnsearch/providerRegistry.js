const fs = require('fs');
const path = require('path');
const { canonicalUrl } = require('./deduplicator');
const { detectLanguage, normalizeText } = require('./normalization');
const { rankResults } = require('./ranker');
const { deduplicate } = require('./deduplicator');
const { isSafePublicUrl } = require('./urlSafety');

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

function createLrclibProvider(fetchImpl = fetch) {
  return { id: 'lrclib', async search(query, options = {}) {
    const response = await fetchImpl(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`, { headers: { Accept: 'application/json', 'User-Agent': 'NourAlHayat/1.0 hymn-search' }, signal: AbortSignal.timeout(options.timeoutMs || 7000) });
    if (!response.ok) throw new Error(`LRCLIB HTTP ${response.status}`);
    const body = await response.json();
    return (Array.isArray(body) ? body : []).slice(0, options.limit || 10).map((item) => {
      const text = item.plainLyrics || item.syncedLyrics || '';
      return { id: `lrclib:${item.id || canonicalUrl(`https://lrclib.net/track/${item.trackName || query}`)}`, title: item.trackName || query, description: item.artistName || '', language: detectLanguage(text), lyrics: { source: 'lrclib', synced: Boolean(item.syncedLyrics), wordSynced: Boolean(item.hasWordSync), instrumental: Boolean(item.instrumental), plainLyrics: item.plainLyrics || undefined }, synchronized: Boolean(item.syncedLyrics), source: { provider: 'lrclib', url: 'https://lrclib.net', attribution: 'LRCLIB public API' } };
    });
  }, async health() { return { ok: true, mode: 'public-api', keyRequired: false }; } };
}

function createLyricsOvhProvider(fetchImpl = fetch) {
  return { id: 'lyrics-ovh', async search(query, options = {}) {
    const parts = query.split(/\s+-\s+/); if (parts.length < 2) return [];
    const [artist, title] = parts; const response = await fetchImpl(`https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`, { headers: { Accept: 'application/json', 'User-Agent': 'NourAlHayat/1.0 hymn-search' }, signal: AbortSignal.timeout(options.timeoutMs || 7000) });
    if (!response.ok) return []; const body = await response.json(); if (!body.lyrics) return [];
    return [{ id: `lyrics-ovh:${artist}:${title}`, title, description: artist, language: detectLanguage(body.lyrics), lyrics: { source: 'lyrics.ovh', synced: false, wordSynced: false, instrumental: false, lines: [], plainLyrics: body.lyrics }, synchronized: false, source: { provider: 'lyrics-ovh', url: 'https://lyrics.ovh', attribution: 'lyrics.ovh public API' } }];
  }, async health() { return { ok: true, mode: 'public-api', keyRequired: false }; } };
}

function createKaralyrProvider(fetchImpl = fetch) {
  return { id: 'karalyr', async search(query, options = {}) {
    const response = await fetchImpl(`https://karalyr.com/api/search?q=${encodeURIComponent(query)}`, { headers: { Accept: 'application/json', 'User-Agent': 'NourAlHayat/1.0', 'X-Karalyr-Client': 'nour-alhayat/1.0' }, signal: AbortSignal.timeout(options.timeoutMs || 7000) });
    if (!response.ok) throw new Error(`Karalyr HTTP ${response.status}`);
    const body = await response.json();
    const records = Array.isArray(body) ? body : (body.results || body.tracks || []);
    return records.slice(0, options.limit || 10).map((item) => {
      const text = item.plainLyrics || item.plain_lyrics || item.syncedLyrics || '';
      return { id: `karalyr:${item.id || canonicalUrl(`https://karalyr.com/track/${item.trackName || item.track_name || query}`)}`, title: item.trackName || item.track_name || query, description: item.artistName || item.artist_name || '', language: detectLanguage(text), lyrics: { source: 'karalyr', synced: Boolean(item.syncedLyrics || item.synced_lyrics), wordSynced: Boolean(item.hasWordSync), plainLyrics: item.plainLyrics || item.plain_lyrics || undefined }, synchronized: Boolean(item.syncedLyrics || item.synced_lyrics), source: { provider: 'karalyr', url: 'https://karalyr.com/docs', attribution: 'Karalyr public API' } };
    });
  }, async health() { return { ok: true, mode: 'public-api', keyRequired: false }; } };
}

function createSyntaxlyProvider(fetchImpl = fetch) {
  return { id: 'lyrics-syntaxly', async search(query, options = {}) {
    const response = await fetchImpl(`https://lyrics.syntaxly.xyz/search/${encodeURIComponent(query)}?type=plain`, { headers: { Accept: 'application/json', 'User-Agent': 'NourAlHayat/1.0' }, signal: AbortSignal.timeout(options.timeoutMs || 7000) });
    if (!response.ok) throw new Error(`Syntaxly lyrics HTTP ${response.status}`);
    const body = await response.json();
    const text = body.lyrics || body.plainLyrics || body.plain_lyrics || '';
    if (!text) return [];
    return [{ id: `syntaxly:${query}`, title: query, description: '', language: detectLanguage(text), lyrics: { source: 'lyrics.syntaxly.xyz', synced: false, wordSynced: false, plainLyrics: text }, synchronized: false, source: { provider: 'lyrics-syntaxly', url: 'https://lyrics.syntaxly.xyz', attribution: 'Syntaxly public lyrics API' } }];
  }, async health() { return { ok: true, mode: 'public-api', keyRequired: false }; } };
}

function createDuckDuckGoProvider(fetchImpl = fetch) {
  return { id: 'duckduckgo-html', async search(query, options = {}) {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(`${query} ترنيمة كلمات`)}`;
    if (!isSafePublicUrl(url, ['duckduckgo.com'])) return [];
    const response = await fetchImpl(url, { headers: { Accept: 'text/html', 'User-Agent': 'Mozilla/5.0 NourAlHayat hymn-search' }, signal: AbortSignal.timeout(options.timeoutMs || 8000) });
    if (!response.ok) throw new Error(`DuckDuckGo HTTP ${response.status}`); const html = await response.text(); const results = [];
    for (const match of html.matchAll(/result__a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
      const href = match[1].replace(/&amp;/g, '&'); const title = match[2].replace(/<[^>]+>/g, '').trim();
      if (!/^https?:\/\//.test(href) || !title) continue; results.push({ id: `ddg:${canonicalUrl(href)}`, title, description: '', language: detectLanguage(title), synchronized: false, source: { provider: 'duckduckgo-html', url: href, attribution: 'DuckDuckGo HTML results' } });
      if (results.length >= (options.limit || 10)) break;
    }
    return results;
  }, async health() { return { ok: true, mode: 'public-html', keyRequired: false }; } };
}

// Coptic sources are intentionally configured by URL: this keeps the adapter
// keyless and makes the source contract explicit instead of hardcoding a
// brittle scraper for a site whose HTML may change.
function createCopticSourceProvider({ id, baseUrl, allowedHost, fetchImpl = fetch }) {
  return { id, async search(query, options = {}) {
    const url = `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}q=${encodeURIComponent(query)}`;
    if (!isSafePublicUrl(url, [allowedHost])) return [];
    const response = await fetchImpl(url, { headers: { Accept: 'text/html', 'User-Agent': 'NourAlHayat/1.0' }, signal: AbortSignal.timeout(options.timeoutMs || 8000) });
    if (!response.ok) throw new Error(`${id} HTTP ${response.status}`);
    const html = await response.text();
    const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>|<\/div>|<\/li>|<\/tr>/gi, '\n')
      .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&')
      .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
      .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)));
    const queryTokens = normalizeText(query).split(/\s+/).filter((token) => token.length > 2 && !['ترنيمة', 'ترانيم', 'hymn', 'hymns', 'lyrics', 'song'].includes(token));
    const lines = text.split(/\n+/).map((line) => line.replace(/\s+/g, ' ').trim()).filter((line) => line.length >= 3 && line.length <= 240);
    const normalizedPage = normalizeText(text);
    // A catalog/index page is not lyrics. Require the searched title tokens to
    // occur in the fetched page before extracting any text from it.
    if (queryTokens.length < 2 || !queryTokens.every((token) => normalizedPage.includes(token))) return [];
    const matched = lines.filter((line) => queryTokens.some((token) => normalizeText(line).includes(token)));
    const start = Math.max(0, lines.indexOf(matched[0]) - 1);
    const lyricLines = (matched.length >= 3 ? lines.slice(start, start + 120) : []).filter((line) => /[\u0600-\u06ffⲀ-⳿]/u.test(line));
    if (lyricLines.length < 3) return [];
    const plainLyrics = lyricLines.join('\n');
    // Reject navigation/search-result pages masquerading as a successful lyric
    // response. This is deliberately strict because these pages commonly have
    // HTTP 200 and contain the query words in their menu/sidebar.
    if (/تسجيل\s+الدخول|ابدأ\s+خدمتك|نتيجة\s+صفحة|ابحث\s+في\s+هذا\s+القسم|المكتبة\s+العربية|subscribe|follow\s+us/i.test(plainLyrics)) return [];
    return [{ id: `${id}:${canonicalUrl(url)}`, title: query, description: 'Coptic source page', language: detectLanguage(plainLyrics), lyrics: { source: id, synced: false, wordSynced: false, plainLyrics }, synchronized: false, source: { provider: id, url, attribution: `Configured Coptic source (${allowedHost})` } }];
  }, async health() { return { ok: true, mode: 'configured-public-source', keyRequired: false, baseUrl }; } };
}

module.exports = { ProviderRegistry, createCachedLyricsProvider, createBraveProvider, createLrclibProvider, createLyricsOvhProvider, createKaralyrProvider, createSyntaxlyProvider, createDuckDuckGoProvider, createCopticSourceProvider };
