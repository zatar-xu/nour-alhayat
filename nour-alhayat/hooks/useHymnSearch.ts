import { useCallback, useState } from 'react';
import { HymnVideo } from '@/types/hymn';
import { searchHymns } from '@/services/hymns/youtubeClient';
import { hymnSearchConfigured, searchHymnsApi } from '@/services/hymns/hymnSearchApi';
import { loadSearch, saveSearch } from '@/services/storage/hymnsCache';

export function useHymnSearch() {
  const [results, setResults] = useState<HymnVideo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);

  const search = useCallback(async (query: string): Promise<void> => {
    if (!query.trim()) return;
    setLoading(true);
    setError(null);
    setFromCache(false);
    try {
      const cached = await loadSearch(query);
      if (cached) {
        setResults(cached.results);
        setFromCache(true);
        return;
      }
      const apiResults = hymnSearchConfigured() ? await searchHymnsApi(query) : [];
      const response = apiResults.length ? { results: apiResults } : await searchHymns(query);
      setResults(response.results);
      await saveSearch(query, { query: query.trim(), results: response.results, fetchedAt: Date.now(), nextPageToken: response.nextPageToken });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'فشل البحث');
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

  return { results, loading, error, fromCache, search };
}
