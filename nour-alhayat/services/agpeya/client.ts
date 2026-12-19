import { AGPEYA_HOURS } from '@/constants/agpeyaHours';
import { AgpeyaHourContent, AgpeyaHourId, AgpeyaMidnightWatch, AgpeyaSection } from '@/types/agpeya';
import agpeyaBundle from '@/data/agpeya-ar.json';

const BASE_URL = (process.env.EXPO_PUBLIC_AGPEYA_API_URL?.trim() || 'https://api.coptic.io/api').replace(/\/$/, '');
type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

async function fetchJson(path: string): Promise<unknown> {
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45_000);
    try {
      const response = await fetch(`${BASE_URL}${path}`, {
        headers: { Accept: 'application/json', 'X-Client-Name': 'nour-alhayat' },
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`تعذر تحميل الأجبية: HTTP ${response.status}`);
      const body = await response.text();
      try {
        return JSON.parse(body) as unknown;
      } catch {
        throw new Error('استجابة الأجبية غير صالحة');
      }
    } catch (cause) {
      lastError = cause instanceof Error && cause.name === 'AbortError'
        ? new Error('انتهت مهلة تحميل الأجبية. تحقق من اتصال الإنترنت.')
        : cause;
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    } finally {
      clearTimeout(timeout);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('تعذر تحميل الأجبية');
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
  if (Array.isArray(value)) return value.map(contentFromValue).filter(Boolean).join('\n\n');
  if (!isRecord(value)) return '';
  const direct = value.content ?? value.text ?? value.body ?? value.verses ?? value.lines ?? value.paragraphs ?? value.prayer ?? value.textAr ?? value.arabic ?? value.ar;
  if (direct !== undefined) return contentFromValue(direct);
  // API responses have used several wrappers over time. Do not silently
  // render an empty card when a valid Arabic text is nested one level deeper.
  return Object.entries(value)
    .filter(([key]) => !['id', 'num', 'number', 'reference', 'ref', 'title', 'titleAr', 'name', 'type', 'kind', 'order'].includes(key))
    .map(([, child]) => contentFromValue(child))
    .filter(Boolean)
    .join('\n\n');
}

function sectionFromValue(value: unknown, type: AgpeyaSection['type'], order: number): AgpeyaSection | null {
  const record = isRecord(value) ? value : {};
  const content = contentFromValue(value);
  if (!content) return null;
  return {
    type,
    titleAr: asString(record.titleAr) ?? asString(record.title) ?? asString(record.name),
    content,
    reference: asString(record.reference) ?? asString(record.ref),
    order,
  };
}

export function mapSections(raw: unknown): AgpeyaSection[] {
  if (isRecord(raw)) {
    const sections: AgpeyaSection[] = [];
    const add = (value: unknown, type: AgpeyaSection['type']) => {
      const section = sectionFromValue(value, type, sections.length);
      if (section) sections.push(section);
    };
    add(raw.introduction, 'introduction');
    add(raw.opening, 'prayer');
    add(raw.hourIntro, 'prayer');
    add(raw.comeLetUsWorship, 'prayer');
    add(raw.thanksgiving, 'prayer');
    add(raw.introductoryPsalm, 'psalm');
    add(raw.psalmsIntro, 'introduction');
    if (Array.isArray(raw.psalms)) raw.psalms.forEach((item) => add(item, 'psalm'));
    add(raw.gospel, 'gospel');
    add(raw.gospelConclusion, 'conclusion');
    add(raw.litanies, 'litanies');
    if (Array.isArray(raw.conclusion)) raw.conclusion.forEach((item) => add(item, 'conclusion'));
    if (Array.isArray(raw.watches)) {
      raw.watches.forEach((watch) => {
        if (!isRecord(watch)) return;
        add({ title: watch.name, content: watch.theme }, 'introduction');
        add(watch.psalmsIntro, 'introduction');
        if (Array.isArray(watch.psalms)) watch.psalms.forEach((item) => add(item, 'psalm'));
        add(watch.gospel, 'gospel');
        add(watch.gospelConclusion, 'conclusion');
        add(watch.litanies, 'litanies');
        if (Array.isArray(watch.conclusion)) watch.conclusion.forEach((item) => add(item, 'conclusion'));
      });
    }
    if (sections.length > 0) return sections;
  }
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
  // Keep the client resilient if the API adds a new wrapper or section name.
  // This prevents a valid prayer response from appearing empty after an API update.
  const collect = (value: unknown, titleAr?: string): void => {
    if (typeof value === 'string') {
      const content = value.trim();
      if (content) sections.push({ type: 'prayer', titleAr, content, order: sections.length });
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item) => collect(item, titleAr));
      return;
    }
    if (!isRecord(value)) return;
    const title = asString(value.titleAr) ?? asString(value.title) ?? asString(value.name) ?? titleAr;
    const candidate = value.content ?? value.text ?? value.body ?? value.verses;
    if (candidate !== undefined) {
      const content = contentFromValue(candidate);
      if (content) sections.push({ type: 'prayer', titleAr: title, content, order: sections.length });
      return;
    }
    Object.entries(value).forEach(([key, child]) => {
      if (!['id', 'name', 'englishName', 'traditionalTime', 'type', 'order'].includes(key)) collect(child, title);
    });
  };
  collect(raw);
  return sections;
}

export async function fetchAgpeyaHour(hourId: AgpeyaHourId): Promise<AgpeyaHourContent> {
  const bundled = (agpeyaBundle as Record<string, unknown>)[hourId];
  if (bundled && !isRecord(bundled) || (bundled && !('error' in (bundled as Record<string, unknown>)))) {
    const meta = AGPEYA_HOURS.find((hour) => hour.id === hourId);
    if (meta) return { hourId, hourNameAr: meta.nameAr, sections: mapSections(bundled), fetchedAt: 0, source: 'bundled' };
  }
  const raw = await fetchJson(`/agpeya/${hourId}?lang=ar`);
  const meta = AGPEYA_HOURS.find((hour) => hour.id === hourId);
  if (!meta) throw new Error('ساعة أجبيّة غير معروفة');
  return { hourId, hourNameAr: meta.nameAr, sections: mapSections(raw), fetchedAt: Date.now(), source: 'coptic.io' };
}

export async function fetchMidnightWatch(watch: AgpeyaMidnightWatch): Promise<AgpeyaSection[]> {
  const bundled = (agpeyaBundle as Record<string, unknown>).midnight;
  if (bundled) return mapSections(bundled);
  return mapSections(await fetchJson(`/agpeya/midnight/watch/${watch}?lang=ar`));
}
