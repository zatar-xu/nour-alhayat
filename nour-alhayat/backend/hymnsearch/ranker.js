const { normalizeText, tokens, detectLanguage } = require('./normalization');

function scoreResult(query, result) {
  const needle = normalizeText(query);
  const title = normalizeText(result.title);
  const text = normalizeText(result.plainLyrics || result.description);
  const queryTokens = tokens(query);
  const titleTokens = new Set(tokens(result.title));
  const overlap = queryTokens.filter((token) => titleTokens.has(token)).length;
  let score = overlap / Math.max(1, queryTokens.length) * 0.55;
  if (title === needle) score += 0.35;
  else if (title.includes(needle) || needle.includes(title)) score += 0.25;
  else if (text.includes(needle)) score += 0.12;
  if (result.synchronized) score += 0.05;
  if (result.source?.provider) score += 0.03;
  if (result.language === detectLanguage(query)) score += 0.02;
  return Math.min(1, Number(score.toFixed(6)));
}

function rankResults(query, results) {
  return results.map((result) => ({ ...result, confidence: scoreResult(query, result) }))
    .sort((a, b) => b.confidence - a.confidence || a.title.localeCompare(b.title));
}

module.exports = { scoreResult, rankResults };
