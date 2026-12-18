import { useEffect, useState } from 'react';
import { getChapter } from '@/services/youversion/client';
import { loadChapter, saveChapter } from '@/services/storage/bibleCache';
import { BibleChapter } from '@/types/bible';

export function useBibleChapter(bookId: string, chapter: number) {
  const [data, setData] = useState<BibleChapter | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load(): Promise<void> {
      setLoading(true);
      setError(null);
      try {
        const cached = await loadChapter(bookId, chapter);
        if (cached && cached.versionId === '13') {
          if (!cancelled) {
            setData(cached);
            setFromCache(true);
            setLoading(false);
          }
          return;
        }

        const fetched = await getChapter(bookId, chapter);
        await saveChapter(bookId, chapter, fetched);
        if (!cancelled) {
          setData(fetched);
          setFromCache(false);
          setLoading(false);
        }
      } catch (cause) {
        if (!cancelled) {
          const message = cause instanceof Error ? cause.message : 'فشل جلب الإصحاح';
          setError(message);
          setLoading(false);
        }
      }
    }

    void load();
    return () => { cancelled = true; };
  }, [bookId, chapter]);

  return { data, loading, error, fromCache };
}
