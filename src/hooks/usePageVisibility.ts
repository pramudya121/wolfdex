import { useMemo } from 'react';
import useSWR from 'swr';
import { listHiddenPages } from '@/lib/pageVisibility.functions';

const PAGE_VISIBILITY_KEY = 'page-visibility';

export function usePageVisibility() {
  const { data, error, mutate } = useSWR(PAGE_VISIBILITY_KEY, () => listHiddenPages());
  const hiddenPages = useMemo(() => new Set<string>(data ?? []), [data]);

  return {
    hiddenPages,
    // A failed lookup leaves pages visible rather than hiding the whole app.
    loading: data === undefined && !error,
    mutate,
  };
}
