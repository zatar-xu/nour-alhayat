import { AGPEYA_HOURS } from '@/constants/agpeyaHours';
import { AgpeyaHourContent, AgpeyaHourId, AgpeyaMidnightWatch, AgpeyaSection } from '@/types/agpeya';

const BASE_URL = 'https://api.coptic.io/api';
type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

async function fetchJson(path: string): Promise<unknown> {
  const response = await fetch(`${BASE_URL}${path}`, {
    headers: { Accept: 'application/json', 'X-Client-Name': 'nour-alhayat' },
  });
  if (!response.ok) throw new Error(`coptic.io error: HTTP ${response.status}`);
  const body = await response.text();
  try {
    return JSON.parse(body) as unknown;
  } catch {
    return body;
  }
}

function asSections(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (!isRecord(raw)) return typeof raw === 'string' ? [raw] : [];
  for (const key of ['sections', 'content', 'prayers', 'data']) {
    const value = raw[key];
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') return [value];
    if (isRecord(value)) return asSections(value);
  }
  return [];
}

function sectionType(value: unknown): AgpeyaSection['type'] {
  if (value === 'psalm' || value === 'gospel' || value === 'litanies' || value === 'introduction' || value === 'conclusion') return value;
  return 'prayer';
}

function contentFromValue(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (!isRecord(value)) return '';
  return (asString(value.content) ?? asString(value.text) ?? asString(value.body) ?? '').trim();
}

function mapSections(raw: unknown): AgpeyaSection[] {
  const sections: AgpeyaSection[] = [];
  for (const [index, item] of asSections(raw).entries()) {
    const content = contentFromValue(item);
    if (!content) continue;
    if (content.length > 500 && typeof item === 'string') {
      content.match(/.{1,500}(?:\s|$)/g)?.forEach((part, partIndex) => sections.push({ type: 'prayer', content: part.trim(), order: index + partIndex }));
      continue;
    }
    const record = isRecord(item) ? item : {};
    sections.push({
      type: sectionType(record.type ?? record.sectionType),
      titleAr: asString(record.titleAr) ?? asString(record.title) ?? asString(record.name),
      content,
      reference: asString(record.reference) ?? asString(record.ref),
      order: typeof record.order === 'number' ? record.order : index,
    });
  }
  return sections;
}

export async function fetchAgpeyaHour(hourId: AgpeyaHourId): Promise<AgpeyaHourContent> {
  const raw = await fetchJson(`/agpeya/${hourId}`);
  const meta = AGPEYA_HOURS.find((hour) => hour.id === hourId);
  if (!meta) throw new Error('ساعة أجبيّة غير معروفة');
  return { hourId, hourNameAr: meta.nameAr, sections: mapSections(raw), fetchedAt: Date.now(), source: 'coptic.io' };
}

export async function fetchMidnightWatch(watch: AgpeyaMidnightWatch): Promise<AgpeyaSection[]> {
  return mapSections(await fetchJson(`/agpeya/midnight/watch/${watch}`));
}
