const crypto = require('crypto');
const { normalizeText } = require('./normalization');

function canonicalUrl(url) {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    for (const key of [...parsed.searchParams.keys()]) if (/^(utm_|fbclid|gclid)/i.test(key)) parsed.searchParams.delete(key);
    return parsed.toString().replace(/\/$/, '');
  } catch { return String(url || ''); }
}

function resultKey(result) {
  return crypto.createHash('sha1').update(`${normalizeText(result.title)}|${canonicalUrl(result.source?.url || result.url)}`).digest('hex');
}

function deduplicate(results) {
  const seen = new Set();
  return results.filter((result) => { const key = result.id || resultKey(result); if (seen.has(key)) return false; seen.add(key); return true; });
}

module.exports = { canonicalUrl, deduplicate };
