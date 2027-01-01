import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ethers } from "ethers";
import { useCurveActivity } from "@/hooks/useCurveActivity";
import { useTokenHolders } from "@/hooks/useTokenHolders";
import { useCurveDetail } from "@/hooks/useLaunchpad";
import { useLaunchpadRegistry } from "@/hooks/useLaunchpadRegistry";
import { useLaunchpadWatchlist } from "@/hooks/useLaunchpadWatchlist";
import { decodeRpcError } from "@/lib/rpc";
import CurveActivityTabs from "./CurveActivityTabs";
import CurveChartPanel from "./CurveChartPanel";
import CurveHeader from "./CurveHeader";
import CurveInfoCard from "./CurveInfoCard";
import CurveOwnerPanel from "./CurveOwnerPanel";
import CurveReferralCard from "./CurveReferralCard";
import CurveStatsRow from "./CurveStatsRow";
import CurveTradePanel from "./CurveTradePanel";
import TokenHoldingsPanel from "./TokenHoldingsPanel";
import { FALLBACK_TOKEN_LOGO, Notice, Skeleton, secondaryButtonClass } from "./ui";

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="relative max-w-7xl mx-auto px-4 pt-6 pb-20">
      <nav aria-label="Breadcrumb" className="mb-5 text-sm">
        <Link
          to="/launchpad"
          className="text-muted-foreground hover:text-wolf-pink transition-colors"
        >
          ← Launchpad
        </Link>
      </nav>
      {children}
    </div>
  );
}

export default function LaunchTokenDetailView({
  address,
  initialBuyAmount = "",
}: {
  address: string;
  initialBuyAmount?: string;
}) {
  const isValidAddress = ethers.utils.isAddress(address);
  const {
    holders: tokenHolders,
    loading: holdersLoading,
    refresh: refreshTokenHolders,
  } = useTokenHolders(isValidAddress ? address : null);
  const {
    data: detail,
    error,
    isLoading,
    mutate,
  } = useCurveDetail(isValidAddress ? address : undefined);
  const {
    data: activity,
    error: activityError,
    isLoading: activityLoading,
    mutate: mutateActivity,
    addConfirmedTrade,
    refreshCachedTrades,
  } = useCurveActivity(detail?.curve, detail?.token);
  const { tokens: registryTokens, refresh: refreshRegistry } = useLaunchpadRegistry();
  const { isWatched, toggleWatch } = useLaunchpadWatchlist();

  if (!isValidAddress) {
    return (
      <Shell>
        <Notice tone="warn">This is not a valid token address.</Notice>
      </Shell>
    );
  }

  if (isLoading) {
    return (
      <Shell>
        <div className="grid gap-4">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
          <Skeleton className="h-96" />
        </div>
      </Shell>
    );
  }

  if (error) {
    return (
      <Shell>
        <Notice tone="error">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{decodeRpcError(error)}</span>
            <button type="button" onClick={() => void mutate()} className={secondaryButtonClass}>
              Retry
            </button>
          </div>
        </Notice>
      </Shell>
    );
  }

  if (!detail) {
    return (
      <Shell>
        <Notice tone="warn">This token is not registered with the launchpad factory.</Notice>
      </Shell>
    );
  }

  const registryToken = registryTokens.find(
    (r) => r.address.toLowerCase() === detail.token.toLowerCase(),
  );
  const logo = registryToken?.logo_url ?? FALLBACK_TOKEN_LOGO;
  const refresh = () => {
    void mutate();
    void mutateActivity();
    void refreshCachedTrades();
    void refreshRegistry();
    void refreshTokenHolders();
  };
  const handleTraded = (trade?: import("@/lib/launchpad/chain").CurveTrade) => {
    if (trade) addConfirmedTrade(trade);
    void mutate();
    void mutateActivity();
    void refreshCachedTrades();
    void refreshTokenHolders();
  };

  return (
    <Shell>
      <CurveHeader
        detail={detail}
        logo={logo}
        isWatched={isWatched(detail.token)}
        onToggleWatch={() => void toggleWatch(detail.token)}
      />

      <div className="mt-5">
        <CurveStatsRow
          detail={detail}
          activity={activity}
          holderCount={
            holdersLoading && tokenHolders.length === 0 ? undefined : tokenHolders.length
          }
        />
      </div>

      {activityError && (
        <div className="mt-5">
          <Notice tone="warn">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>
                {activity?.fullHistory || activity?.partial
                  ? "The live RPC snapshot could not be refreshed. Supabase trade history remains visible."
                  : "Activity could not be loaded from the network. Chart and holder data may be incomplete."}
              </span>
              <button
                type="button"
                onClick={() => void mutateActivity()}
                className={secondaryButtonClass}
              >
                Retry activity
              </button>
            </div>
          </Notice>
        </div>
      )}
      {activityLoading && (
        <p className="mt-5 text-sm text-muted-foreground" role="status">
          Loading trades and live curve data…
        </p>
      )}

      <div className="mt-5 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          <CurveChartPanel
            detail={detail}
            activity={activity}
            activityUnavailable={Boolean(activityError) && !activity && !activityLoading}
          />
          <CurveActivityTabs
            detail={detail}
            activity={activity}
            activityUnavailable={Boolean(activityError) && !activity && !activityLoading}
          />
        </div>
        <aside
          aria-label="Trade and token details"
          className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-20"
        >
          <CurveTradePanel
            detail={detail}
            onTraded={handleTraded}
            initialBuyAmount={initialBuyAmount}
          />
          <CurveInfoCard
            detail={detail}
            trades={activity?.trades}
            logo={logo}
            socialLinks={registryToken?.social_links}
          />
          <CurveReferralCard detail={detail} />
        </aside>
      </div>

      <section aria-label="Token management" className="mt-8 space-y-4">
        <CurveOwnerPanel detail={detail} registryToken={registryToken} onChanged={refresh} />
        <TokenHoldingsPanel detail={detail} onChanged={refresh} />
      </section>
    </Shell>
  );
}
