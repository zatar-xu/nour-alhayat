const ARABIC_DIACRITICS = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed]/g;
const TATWEEL = /\u0640/g;

function normalizeArabic(value) {
  return value
    .normalize('NFKC')
    .replace(ARABIC_DIACRITICS, '')
    .replace(TATWEEL, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[ى]/g, 'ي')
    .replace(/[ؤ]/g, 'و')
    .replace(/[ئ]/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeCoptic(value) {
  return value.normalize('NFKC').replace(/[\u0300-\u036f]/g, '');
}

function normalizeText(value) {
  return String(value || '')
    .normalize('NFKC')
    .replace(ARABIC_DIACRITICS, '')
    .replace(TATWEEL, '')
    .replace(/[\u200c\u200d]/g, '')
    .replace(/[\u2018\u2019\u201c\u201d]/g, "'")
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLocaleLowerCase();
}

function detectLanguage(value) {
  const text = String(value || '');
  if (/[Ⲁ-⳿Ͱ-Ͽ]/u.test(text)) return 'cop';
  if (/[؀-ۿ]/u.test(text)) return 'ar';
  if (/[a-z]/iu.test(text)) return 'en';
  return 'und';
}

function tokens(value) { return normalizeText(value).split(/\s+/).filter(Boolean); }

module.exports = { normalizeArabic, normalizeCoptic, normalizeText, detectLanguage, tokens };
