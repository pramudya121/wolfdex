import { toast } from 'sonner';
import { DEX_PAGES, type DexPagePath } from '@/lib/pageVisibility';
import { usePageVisibility } from '@/hooks/usePageVisibility';

interface PageVisibilityControlProps {
  pageKey: DexPagePath;
}

/** Top bar shown to owner and manager wallets on every managed page. */
export default function PageVisibilityControl({ pageKey }: PageVisibilityControlProps) {
  const { hiddenPages, setPageHidden } = usePageVisibility();
  const label = DEX_PAGES.find(page => page.path === pageKey)?.label ?? pageKey;
  const hidden = hiddenPages.has(pageKey);

  const toggle = () => {
    setPageHidden(pageKey, !hidden);
    toast.success(`${label} is now ${hidden ? 'visible' : 'hidden from visitors'}`);
  };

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
        onClick={toggle}
        className="shrink-0 rounded-lg border border-wolf-gold/50 px-3 py-1.5 text-xs font-semibold text-wolf-gold transition-colors hover:bg-wolf-gold/15 wolf-focus-ring"
      >
        {hidden ? 'Show page' : 'Hide page'}
      </button>
    </div>
  );
}
