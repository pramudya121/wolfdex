import { useState } from 'react';
import { toast } from 'sonner';
import { ethers } from 'ethers';
import { DEX_PAGES, buildPageVisibilityMessage } from '@/lib/pageVisibility';
import { setPageVisibility } from '@/lib/pageVisibility.functions';
import { usePageVisibility } from '@/hooks/usePageVisibility';

interface PageVisibilityPanelProps {
  signer: ethers.Signer | null;
}

export default function PageVisibilityPanel({ signer }: PageVisibilityPanelProps) {
  const { hiddenPages, loading, mutate } = usePageVisibility();
  const [busyPath, setBusyPath] = useState<string | null>(null);

  const togglePage = async (path: string, label: string, hidden: boolean) => {
    if (!signer) {
      toast.error('Connect the owner or manager wallet first');
      return;
    }
    setBusyPath(path);
    try {
      const timestamp = Date.now();
      const signature = await signer.signMessage(buildPageVisibilityMessage(path, hidden, timestamp));
      await setPageVisibility({ data: { pageKey: path, hidden, timestamp, signature } });
      await mutate();
      toast.success(`${label} is now ${hidden ? 'hidden from visitors' : 'visible'}`);
    } catch (e: any) {
      toast.error(e?.message || 'Failed to update page visibility');
    } finally {
      setBusyPath(null);
    }
  };

  return (
    <section aria-labelledby="page-visibility-heading" className="wolf-card rounded-2xl p-6">
      <div className="mb-5">
        <h2 id="page-visibility-heading" className="text-lg font-bold">Page Visibility</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Hidden pages are removed from the navigation and show an unavailable notice to visitors. Owner and
          manager wallets can still open them.
        </p>
        {!signer && (
          <p className="mt-2 text-xs text-wolf-gold">Connect the owner or manager wallet to change visibility.</p>
        )}
      </div>

      {loading ? (
        <p className="py-6 text-sm text-muted-foreground">Loading page status…</p>
      ) : (
        <ul className="divide-y divide-wolf-border/30">
          {DEX_PAGES.map(page => {
            const hidden = hiddenPages.has(page.path);
            const busy = busyPath === page.path;
            return (
              <li key={page.path} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold">{page.label}</div>
                  <div className="truncate font-mono text-[11px] text-muted-foreground">{page.path}</div>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span
                    className={`text-xs font-medium ${hidden ? 'text-wolf-red' : 'text-muted-foreground'}`}
                  >
                    {hidden ? 'Hidden' : 'Visible'}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={!hidden}
                    aria-label={`Show ${page.label} to visitors`}
                    disabled={!signer || busy}
                    onClick={() => togglePage(page.path, page.label, !hidden)}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full border transition-colors disabled:opacity-50 wolf-focus-ring ${
                      hidden ? 'border-wolf-border/40 bg-wolf-surface' : 'border-wolf-pink/50 bg-wolf-pink/40'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full bg-foreground transition-transform ${
                        hidden ? 'translate-x-1' : 'translate-x-6'
                      }`}
                    />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
