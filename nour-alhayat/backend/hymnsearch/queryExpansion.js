const { normalizeArabic, normalizeCoptic, normalizeText, detectLanguage } = require('./normalization');

function expandQuery(query) {
  const original = String(query || '').trim();
  if (!original) return [];
  const values = new Set([original, normalizeText(original)]);
  const language = detectLanguage(original);
  if (language === 'ar') values.add(normalizeArabic(original));
  if (language === 'cop') values.add(normalizeCoptic(original));
  if (language === 'ar') values.add(`${normalizeArabic(original)} ترنيمة`);
  if (language === 'cop') values.add(`${normalizeCoptic(original)} Coptic hymn`);
  if (language === 'en') values.add(`${original} hymn lyrics`);
  return [...values].filter(Boolean).slice(0, 8);
}

module.exports = { expandQuery };
