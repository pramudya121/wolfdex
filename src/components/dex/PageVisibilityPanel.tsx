import { toast } from 'sonner';
import { DEX_PAGES, type DexPagePath } from '@/lib/pageVisibility';
import { usePageVisibility } from '@/hooks/usePageVisibility';

export default function PageVisibilityPanel() {
  const { hiddenPages, setPageHidden } = usePageVisibility();

  const toggle = (path: DexPagePath, label: string, hidden: boolean) => {
    setPageHidden(path, hidden);
    toast.success(`${label} is now ${hidden ? 'hidden from visitors' : 'visible'}`);
  };

  return (
    <section aria-labelledby="page-visibility-heading" className="wolf-card rounded-2xl p-6">
      <div className="mb-5">
        <h2 id="page-visibility-heading" className="text-lg font-bold">Page Visibility</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Hidden pages are removed from the navigation and show an unavailable notice. Owner and manager wallets
          can still open them. Changes are saved in this browser only.
        </p>
      </div>

      <ul className="divide-y divide-wolf-border/30">
        {DEX_PAGES.map(page => {
          const hidden = hiddenPages.has(page.path);
          return (
            <li key={page.path} className="flex items-center justify-between gap-4 py-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold">{page.label}</div>
                <div className="truncate font-mono text-[11px] text-muted-foreground">{page.path}</div>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span className={`text-xs font-medium ${hidden ? 'text-wolf-red' : 'text-muted-foreground'}`}>
                  {hidden ? 'Hidden' : 'Visible'}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={!hidden}
                  aria-label={`Show ${page.label} to visitors`}
                  onClick={() => toggle(page.path, page.label, !hidden)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full border transition-colors wolf-focus-ring ${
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
    </section>
  );
}
