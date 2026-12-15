import { useEffect, useState } from 'react';
import { fetchAgpeyaHour } from '@/services/agpeya/client';
import { loadHour, saveHour } from '@/services/storage/agpeyaCache';
import { AgpeyaHourContent, AgpeyaHourId } from '@/types/agpeya';

export function useAgpeyaHour(hourId: AgpeyaHourId) {
  const [data, setData] = useState<AgpeyaHourContent | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<void> {
      setLoading(true);
      setError(null);
      try {
        const cached = await loadHour(hourId);
        if (cached && cached.sections.length > 0) {
          if (!cancelled) { setData(cached); setFromCache(true); setLoading(false); }
          return;
        }
        const fetched = await fetchAgpeyaHour(hourId);
        if (fetched.sections.length === 0) throw new Error('الساعة غير متاحة حالياً');
        await saveHour(hourId, fetched);
        if (!cancelled) { setData(fetched); setFromCache(false); setLoading(false); }
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : 'فشل جلب صلوات الساعة');
          setLoading(false);
        }
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [hourId]);

  return { data, loading, error, fromCache };
}
