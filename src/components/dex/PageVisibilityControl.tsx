import type { ethers } from 'ethers';
import { DEX_PAGES, type DexPagePath } from '@/lib/pageVisibility';
import { usePageVisibilityEditor } from '@/hooks/usePageVisibility';

interface PageVisibilityControlProps {
  pageKey: DexPagePath;
  signer: ethers.Signer | null;
}

/** Top bar shown to owner and manager wallets on every managed page. */
export default function PageVisibilityControl({ pageKey, signer }: PageVisibilityControlProps) {
  const { hiddenPages, busyKey, setHidden } = usePageVisibilityEditor(signer);
  const label = DEX_PAGES.find(page => page.path === pageKey)?.label ?? pageKey;
  const hidden = hiddenPages.has(pageKey);
  const busy = busyKey === pageKey;

  return (
    <div
      role="region"
      aria-label="Page visibility"
      className="mx-auto mb-4 flex max-w-5xl flex-wrap items-center justify-between gap-3 rounded-xl border border-wolf-gold/40 bg-wolf-gold/10 px-4 py-2.5"
    >
      <p className="text-xs text-wolf-gold">
        {hidden
          ? `${label} is hidden from visitors. Only owner and manager wallets can see it.`
          : `${label} is visible to all visitors.`}
      </p>
      <button
        type="button"
        disabled={!signer || busy}
        onClick={() => setHidden(pageKey, label, !hidden)}
        className="shrink-0 rounded-lg border border-wolf-gold/50 px-3 py-1.5 text-xs font-semibold text-wolf-gold transition-colors hover:bg-wolf-gold/15 disabled:opacity-50 wolf-focus-ring"
      >
        {busy ? 'Waiting for signature…' : hidden ? 'Show page' : 'Hide page'}
      </button>
    </div>
  );
}
