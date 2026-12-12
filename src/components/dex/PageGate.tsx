import type { ReactNode } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { useDexContext } from '@/context/DexContext';
import { useAggregatorOwner } from '@/hooks/useAggregator';
import { usePageVisibility } from '@/hooks/usePageVisibility';
import { findComingSoonPath, findPageKey, isPageManagerWallet } from '@/lib/pageVisibility';
import { ComingSoonCover, ComingSoonNotice } from './ComingSoonCover';
import PageVisibilityControl from './PageVisibilityControl';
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
  const isComingSoon = findComingSoonPath(location.pathname) !== undefined;
  if (!pageKey && !isComingSoon) return <>{children}</>;

  const isComingSoonViewer = isPageManagerWallet(wallet.address);
  if (isComingSoon && !isComingSoonViewer) return <ComingSoonCover />;

  // Hidden pages wait for the owner check so owners never see the unavailable message flash. The owner lookup always settles.
  const isHidden = !!pageKey && !visibilityLoading && hiddenPages.has(pageKey);
  if (isHidden && ownerLoading) {
    return (
      <div className="flex justify-center py-24">
        <WolfSpinner size={28} />
      </div>
    );
  }

  const canManagePages = isOwner || isComingSoonViewer;
  if (isHidden && !canManagePages) return <PageUnavailable />;

  return (
    <>
      {isComingSoon && isComingSoonViewer && <ComingSoonNotice />}
      {canManagePages && pageKey && <PageVisibilityControl pageKey={pageKey} signer={wallet.signer} />}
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
