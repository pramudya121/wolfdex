import type { ReactNode } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { useDexContext } from '@/context/DexContext';
import { useAggregatorOwner } from '@/hooks/useAggregator';
import { usePageVisibility } from '@/hooks/usePageVisibility';
import { findPageKey, isPageManagerWallet } from '@/lib/pageVisibility';
import { WolfSpinner } from './ui/WolfSkeleton';

interface PageGateProps {
  children: ReactNode;
}

export default function PageGate({ children }: PageGateProps) {
  const location = useLocation();
  const { wallet } = useDexContext();
  const { isOwner, loading: ownerLoading } = useAggregatorOwner(wallet.address);
  const { hiddenPages, loading: visibilityLoading } = usePageVisibility();

  const pageKey = findPageKey(location.pathname);
  if (!pageKey) return <>{children}</>;

  if (ownerLoading || visibilityLoading) {
    return (
      <div className="flex justify-center py-24">
        <WolfSpinner size={28} />
      </div>
    );
  }

  if (!hiddenPages.has(pageKey)) return <>{children}</>;

  const canViewHidden = isOwner || isPageManagerWallet(wallet.address);
  if (!canViewHidden) return <PageUnavailable />;

  return (
    <>
      <p className="mx-auto mb-4 max-w-5xl rounded-xl border border-wolf-gold/40 bg-wolf-gold/10 px-4 py-2 text-xs text-wolf-gold">
        This page is hidden from visitors. Only owner and manager wallets can see it.
      </p>
      {children}
    </>
  );
}

function PageUnavailable() {
  return (
    <section className="wolf-card mx-auto max-w-lg rounded-2xl p-10 text-center">
      <h1 className="text-xl font-bold">This page is currently unavailable</h1>
      <p className="mt-2 text-sm text-muted-foreground">It has been temporarily hidden. Please check back later.</p>
      <Link
        to="/"
        className="wolf-btn-primary mt-6 inline-flex items-center rounded-xl px-5 py-2.5 text-sm font-medium"
      >
        Back to home
      </Link>
    </section>
  );
}
