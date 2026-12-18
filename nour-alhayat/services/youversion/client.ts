import { BibleChapter, BibleVerse } from '@/types/bible';
import { getBookById } from '@/constants/bibleBooks';
import bibleBundle from '@/data/bible-ar-vd.json';

const API_KEY = process.env.EXPO_PUBLIC_YOUVERSION_APP_KEY;
const DEFAULT_BIBLE_ID = process.env.EXPO_PUBLIC_YOUVERSION_BIBLE_ID ?? '13';
const BASE_URL = 'https://api.youversion.com/v1';
const VAN_DYCK_BASE_URL = 'https://ebible.org/arb-vd';

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

async function fetchWithRetry<T>(url: string, retries = 1): Promise<T> {
  try {
    const response = await fetch(url, {
      headers: { 'x-yvp-app-key': API_KEY, Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return (await response.json()) as T;
  } catch (error) {
    if (retries > 0) return fetchWithRetry<T>(url, retries - 1);
    throw error;
  }
}

function decodeHtml(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, decimal: string) => String.fromCodePoint(Number(decimal)))
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseVanDyckVerses(content: string): BibleVerse[] {
  const verses: BibleVerse[] = [];
  const versePattern = /<span[^>]*class=["'][^"']*\bverse\b[^"']*["'][^>]*id=["']V(\d+)["'][^>]*>[\s\S]*?<\/span>([\s\S]*?)(?=<span[^>]*class=["'][^"']*\bverse\b|<\/div>)/gi;
  let match: RegExpExecArray | null;
  while ((match = versePattern.exec(content)) !== null) {
    const number = Number(match[1]);
    const text = decodeHtml(match[2]);
    if (Number.isFinite(number) && text) verses.push({ number, text });
  }
  return verses;
}

async function getVanDyckChapter(bookId: string, chapter: number): Promise<BibleChapter> {
  const width = bookId === 'PSA' ? 3 : 2;
  const url = `${VAN_DYCK_BASE_URL}/${encodeURIComponent(bookId)}${String(chapter).padStart(width, '0')}.htm`;
  const response = await fetch(url, { headers: { Accept: 'text/html' } });
  if (!response.ok) throw new Error(`فشل تحميل نص فانديك: HTTP ${response.status}`);
  const verses = parseVanDyckVerses(await response.text());
  if (verses.length === 0) throw new Error('لم يتم العثور على نص الإصحاح');
  return {
    bookId,
    bookName: getBookById(bookId)?.name ?? bookId,
    chapter,
    verses,
    versionId: '13',
    fetchedAt: Date.now(),
  };
}

function parseVerses(content: string): BibleVerse[] {
  const verses: BibleVerse[] = [];
  const versePattern = /<span[^>]*class=["'][^"']*\byv-v\b[^"']*["'][^>]*\bv=["'](\d+)["'][^>]*>[\s\S]*?<span[^>]*class=["'][^"']*\byv-vlbl\b[^"']*["'][^>]*>[\s\S]*?<\/span>([\s\S]*?)<\/span>/g;
  let match: RegExpExecArray | null;
  while ((match = versePattern.exec(content)) !== null) {
    const number = Number(match[1]);
    const text = decodeHtml(match[2]);
    if (Number.isFinite(number) && text) verses.push({ number, text });
  }

  if (verses.length > 0) return verses;
  const plainText = decodeHtml(content);
  return plainText ? [{ number: 1, text: plainText }] : [];
}

export async function getChapter(bookId: string, chapter: number, versionId = DEFAULT_BIBLE_ID): Promise<BibleChapter> {
  if (!Number.isInteger(chapter) || chapter < 1) throw new Error('رقم الإصحاح غير صالح');
  if (versionId === '13') {
    const bundled = (bibleBundle.books as Record<string, Record<string, BibleVerse[]>>)[bookId]?.[String(chapter)];
    if (bundled?.length) return { bookId, bookName: getBookById(bookId)?.name ?? bookId, chapter, verses: bundled, versionId: '13', fetchedAt: 0 };
    return getVanDyckChapter(bookId, chapter);
  }
  if (!API_KEY) throw new Error('لم يتم ضبط EXPO_PUBLIC_YOUVERSION_APP_KEY');

  // Using raw fetch, package unavailable. YouVersion's chapter resource is metadata-only;
  // the passages endpoint supplies the Bible text.
  const passageId = encodeURIComponent(`${bookId}.${chapter}`);
  const url = `${BASE_URL}/bibles/${encodeURIComponent(versionId)}/passages/${passageId}?format=html&include_headings=false&include_notes=false`;
  const response = await fetchWithRetry<unknown>(url);
  if (!isRecord(response)) throw new Error('استجابة غير صالحة من YouVersion');

  const content = asString(response.content) ?? '';
  const verses = parseVerses(content);
  if (verses.length === 0) throw new Error('لم يتم العثور على نص الإصحاح');

  return {
    bookId,
    bookName: asString(response.reference) ?? bookId,
    chapter,
    verses,
    versionId,
    fetchedAt: Date.now(),
  };
}
