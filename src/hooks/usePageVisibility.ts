import { useMemo, useState } from 'react';
import useSWR from 'swr';
import { toast } from 'sonner';
import type { ethers } from 'ethers';
import { buildPageVisibilityMessage } from '@/lib/pageVisibility';
import { listHiddenPages, setPageVisibility } from '@/lib/pageVisibility.functions';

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

/** Hides or shows a page. Each change is signed by the connected owner or manager wallet. */
export function usePageVisibilityEditor(signer: ethers.Signer | null) {
  const { hiddenPages, loading, mutate } = usePageVisibility();
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const setHidden = async (pageKey: string, label: string, hidden: boolean) => {
    if (!signer) {
      toast.error('Connect the owner or manager wallet first');
      return;
    }
    setBusyKey(pageKey);
    try {
      const timestamp = Date.now();
      const signature = await signer.signMessage(buildPageVisibilityMessage(pageKey, hidden, timestamp));
      await setPageVisibility({ data: { pageKey, hidden, timestamp, signature } });
      await mutate();
      toast.success(`${label} is now ${hidden ? 'hidden from visitors' : 'visible'}`);
    } catch (e: any) {
      toast.error(e?.message || 'Failed to update page visibility');
    } finally {
      setBusyKey(null);
    }
  };

  return { hiddenPages, loading, busyKey, setHidden };
}
