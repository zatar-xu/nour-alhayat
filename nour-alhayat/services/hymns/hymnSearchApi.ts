import { HymnVideo } from '@/types/hymn';
const configuredSearchBackend = (process.env.EXPO_PUBLIC_HYMNSEARCH_API_URL || process.env.EXPO_PUBLIC_HYMNS_API_URL)?.replace(/\/$/, '');
const BASE_URL = (configuredSearchBackend === 'https://nour-alhayat-production.up.railway.app' ? 'https://nour-alhayat-backend-production.up.railway.app' : configuredSearchBackend || 'https://nour-alhayat-backend-production.up.railway.app');
type SearchItem = { title?: string; description?: string; source?: { url?: string; provider?: string } };
function youtubeId(url?: string): string | null { try { const parsed = new URL(url || ''); return parsed.searchParams.get('v') || parsed.pathname.split('/').pop() || null; } catch { return null; } }
export function hymnSearchConfigured(): boolean { return Boolean(BASE_URL); }
export async function searchHymnsApi(query: string, signal?: AbortSignal): Promise<HymnVideo[]> {
  if (!BASE_URL) return [];
  const response = await fetch(`${BASE_URL}/api/v1/search?q=${encodeURIComponent(query)}&limit=25`, { signal });
  if (!response.ok) throw new Error(`Hymn search HTTP ${response.status}`);
  const body = await response.json() as { results?: SearchItem[] };
  return (body.results || []).flatMap((item) => { const id = youtubeId(item.source?.url); if (!id) return []; return [{ videoId: id, title: item.title || query, channelTitle: item.description || item.source?.provider || 'Hymn source', publishedAt: '', thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` }]; });
}
