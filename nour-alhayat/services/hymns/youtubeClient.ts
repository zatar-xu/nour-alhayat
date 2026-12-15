import { HymnVideo } from '@/types/hymn';

const API_KEY = process.env.EXPO_PUBLIC_YOUTUBE_API_KEY;
const BASE_URL = 'https://www.googleapis.com/youtube/v3';
type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function errorMessage(status: number, body: unknown): string {
  if (status === 403 && isRecord(body) && isRecord(body.error) && Array.isArray(body.error.errors)) {
    const quotaError = body.error.errors.find((item) => isRecord(item) && item.reason === 'quotaExceeded');
    if (quotaError) return 'تم استهلاك حصة YouTube اليومية، حاول غداً';
  }
  if (isRecord(body) && isRecord(body.error) && asString(body.error.message)) return asString(body.error.message) as string;
  return `YouTube error ${status}`;
}

async function readResponse(response: Response): Promise<unknown> {
  const text = await response.text();
  try { return JSON.parse(text) as unknown; } catch { return {}; }
}

function toVideo(item: unknown): HymnVideo | null {
  if (!isRecord(item) || !isRecord(item.snippet)) return null;
  const idRecord = isRecord(item.id) ? item.id : null;
  const videoId = asString(idRecord?.videoId) ?? asString(item.id);
  const title = asString(item.snippet.title);
  const channelTitle = asString(item.snippet.channelTitle);
  const publishedAt = asString(item.snippet.publishedAt);
  if (!videoId || !title || !channelTitle || !publishedAt) return null;
  const thumbnails = isRecord(item.snippet.thumbnails) ? item.snippet.thumbnails : {};
  const maxres = isRecord(thumbnails.maxres) ? asString(thumbnails.maxres.url) : undefined;
  const high = isRecord(thumbnails.high) ? asString(thumbnails.high.url) : undefined;
  return { videoId, title, channelTitle, publishedAt, thumbnail: maxres ?? high ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` };
}

export async function searchHymns(query: string, pageToken?: string): Promise<{ results: HymnVideo[]; nextPageToken?: string }> {
  if (!API_KEY) throw new Error('مفتاح YouTube API غير مضبوط');
  const normalizedQuery = query.trim();
  if (!normalizedQuery) return { results: [] };
  const params = new URLSearchParams({
    part: 'snippet',
    q: `${normalizedQuery} ترنيمة`,
    type: 'video',
    maxResults: '25',
    videoEmbeddable: 'true',
    key: API_KEY,
  });
  if (pageToken) params.set('pageToken', pageToken);
  const response = await fetch(`${BASE_URL}/search?${params.toString()}`);
  const body = await readResponse(response);
  if (!response.ok) throw new Error(errorMessage(response.status, body));
  const items = isRecord(body) && Array.isArray(body.items) ? body.items : [];
  const results = items.map(toVideo).filter((video): video is HymnVideo => video !== null);
  return { results, nextPageToken: isRecord(body) ? asString(body.nextPageToken) : undefined };
}

export async function getVideosDetails(videoIds: string[]): Promise<HymnVideo[]> {
  if (!API_KEY) throw new Error('مفتاح YouTube API غير مضبوط');
  if (videoIds.length === 0) return [];
  const params = new URLSearchParams({ part: 'snippet,contentDetails', id: videoIds.slice(0, 50).join(','), key: API_KEY });
  const response = await fetch(`${BASE_URL}/videos?${params.toString()}`);
  const body = await readResponse(response);
  if (!response.ok) throw new Error(errorMessage(response.status, body));
  const items = isRecord(body) && Array.isArray(body.items) ? body.items : [];
  return items.map((item) => {
    const video = toVideo(item);
    if (!video || !isRecord(item) || !isRecord(item.contentDetails)) return video;
    return { ...video, duration: asString(item.contentDetails.duration) };
  }).filter((video): video is HymnVideo => video !== null);
}
