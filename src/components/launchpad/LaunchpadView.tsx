import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import type { BigNumber } from "ethers";
import { Grid2X2, List, Plus, Settings2 } from "lucide-react";
import { useDexContext } from "@/context/DexContext";
import { useLaunchpadAdmin } from "@/hooks/useLaunchpadAdmin";
import { useFactoryInfo, useLaunchpadTokens, useLaunchpadTradeWindows } from "@/hooks/useLaunchpad";
import { useLaunchpadRegistry } from "@/hooks/useLaunchpadRegistry";
import { useLaunchpadWatchlist } from "@/hooks/useLaunchpadWatchlist";
import { useNativeUsdPrice } from "@/hooks/useLtcUsdPrice";
import type { LaunchTokenSummary } from "@/lib/launchpad/chain";
import { fmtEth, sameAddress } from "@/lib/launchpad/format";
import LaunchTokenCard from "./LaunchTokenCard";
import LaunchTokenTable from "./LaunchTokenTable";
import LaunchpadTrendingPanel from "./LaunchpadTrendingPanel";
import { Notice, Skeleton, Stat, secondaryButtonClass } from "./ui";

type MarketFilter = "all" | "bonding" | "graduated" | "trending" | "watchlist" | "mine";
type MarketSort = "marketCap" | "raised" | "progress" | "newest";
type ViewMode = "grid" | "table";

const FILTERS: Array<{ id: MarketFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "bonding", label: "Bonding" },
  { id: "graduated", label: "Graduated" },
  { id: "trending", label: "Trending" },
  { id: "watchlist", label: "Watchlist" },
  { id: "mine", label: "My launches" },
];

const SORTS: Array<{ id: MarketSort; label: string }> = [
  { id: "marketCap", label: "Market cap" },
  { id: "raised", label: "Raised" },
  { id: "progress", label: "Progress" },
  { id: "newest", label: "Newest" },
];

const PAGE_SIZE = 24;

function byDescending(a: BigNumber | null, b: BigNumber | null): number {
  if (!a || !b) return a ? -1 : b ? 1 : 0;
  if (a.eq(b)) return 0;
  return a.gt(b) ? -1 : 1;
}

function sortLaunches(launches: LaunchTokenSummary[], sort: MarketSort): LaunchTokenSummary[] {
  switch (sort) {
    case "marketCap":
      return [...launches].sort((a, b) => byDescending(a.marketCapWei, b.marketCapWei));
    case "raised":
      return [...launches].sort((a, b) => byDescending(a.raisedWei, b.raisedWei));
    case "progress":
      return [...launches].sort((a, b) => (b.progress ?? -1) - (a.progress ?? -1));
    case "newest":
      return launches;
  }
}

export default function LaunchpadView() {
  const { wallet } = useDexContext();
  const { isAdmin } = useLaunchpadAdmin();
  const nativeUsd = useNativeUsdPrice();
  const {
    data: tokens,
    error,
    isLoading,
    isLoadingMore,
    hasMore,
    loadMore,
    mutate,
  } = useLaunchpadTokens();
  const { data: tradeWindows, isLoading: loadingTradeWindows } = useLaunchpadTradeWindows(tokens);
  const { data: factory } = useFactoryInfo();
  const { tokens: registryTokens } = useLaunchpadRegistry();
  const [filter, setFilter] = useState<MarketFilter>("all");
  const [sort, setSort] = useState<MarketSort>("marketCap");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const { watchlist, isSynced: watchlistSynced, toggleWatch } = useLaunchpadWatchlist();

  const launches = useMemo(
    () =>
      (tokens ?? []).map((token) => ({
        ...token,
        ...(tradeWindows?.[token.token.toLowerCase()] ?? {}),
      })),
    [tokens, tradeWindows],
  );
  const logoByAddress = useMemo(
    () => new Map(registryTokens.map((r) => [r.address.toLowerCase(), r.logo_url ?? ""])),
    [registryTokens],
  );
  const sortedForRank = useMemo(() => sortLaunches(launches, "marketCap"), [launches]);
  const rankByAddress = useMemo(
    () => new Map(sortedForRank.map((t, index) => [t.token.toLowerCase(), index + 1])),
    [sortedForRank],
  );
  const graduatedCount = launches.filter((t) => t.graduated).length;
  const myLaunchCount = wallet.address
    ? launches.filter((t) => sameAddress(t.creator, wallet.address)).length
    : null;
  const watchedCount = launches.filter((t) => watchlist.has(t.token.toLowerCase())).length;
  const trendingCount = launches.filter((t) => t.change24hPercent !== null).length;

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    const matches = launches.filter((t) => {
      if (filter === "bonding" && t.graduated !== false) return false;
      if (filter === "graduated" && t.graduated !== true) return false;
      if (filter === "trending" && t.change24hPercent === null) return false;
      if (filter === "watchlist" && !watchlist.has(t.token.toLowerCase())) return false;
      if (filter === "mine" && !sameAddress(t.creator, wallet.address)) return false;
      if (!query) return true;
      return [t.token, t.name, t.symbol].some((field) => field?.toLowerCase().includes(query));
    });
    if (filter === "trending") {
      return [...matches].sort(
        (a, b) => (b.change24hPercent ?? -Infinity) - (a.change24hPercent ?? -Infinity),
      );
    }
    return sortLaunches(matches, sort);
  }, [launches, filter, sort, search, watchlist, wallet.address]);

  const shown = visible.slice(0, limit);
  const canLoadMore =
    hasMore &&
    (factory?.allTokensLength == null || (tokens?.length ?? 0) < factory.allTokensLength);

  const selectFilter = (next: MarketFilter) => {
    setFilter(next);
    setLimit(PAGE_SIZE);
  };

  const changeSearch = (value: string) => {
    setSearch(value);
    setLimit(PAGE_SIZE);
  };

  return (
    <div className="relative mx-auto max-w-7xl overflow-x-hidden px-4 pt-6 pb-20">
      <header className="mb-7 flex flex-col gap-4 border-b border-wolf-border/30 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-wolf-pink">
            <span className="size-1.5 rounded-full bg-wolf-green" aria-hidden="true" />
            LitVM LiteForge · Launchpad
          </p>
          <h1 className="text-balance text-3xl font-black tracking-tight sm:text-4xl">
            Discover new tokens
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Follow bonding curves from launch to graduation, compare live market data, and find your
            next trade.
          </p>
        </div>
        <p className="max-w-sm rounded-xl border border-wolf-border/30 bg-wolf-surface/50 px-4 py-3 text-xs leading-relaxed text-muted-foreground sm:max-w-xs">
          Token prices and progress are read from on-chain launchpad data. Recent activity may take
          a moment to index.
        </p>
      </header>

      <dl className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat
          label="Launches"
          value={
            factory?.allTokensLength != null
              ? String(factory.allTokensLength)
              : tokens
                ? String(launches.length)
                : "—"
          }
        />
        <Stat
          label="Graduated"
          value={tokens ? String(graduatedCount) : "—"}
          hint="Among the latest launches"
        />
        <Stat
          label="Your launches"
          value={myLaunchCount === null ? "Connect wallet" : tokens ? String(myLaunchCount) : "—"}
        />
        <Stat label="Creation fee" value={fmtEth(factory?.creationFee ?? null, 4)} />
      </dl>

      <section aria-labelledby="market-heading" className="min-w-0">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="market-heading" className="text-xl font-bold">
              Market
            </h2>
            <p className="text-xs text-muted-foreground" aria-live="polite">
              {isLoading && !tokens
                ? "Loading launches…"
                : `${visible.length} of ${launches.length} loaded · ${filter === "trending" ? "ranked by 24h change" : `sorted by ${SORTS.find((option) => option.id === sort)?.label.toLowerCase()}`}`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/launchpad/create"
              className="inline-flex items-center gap-1.5 rounded-xl bg-wolf-pink px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
            >
              <Plus className="size-4" aria-hidden="true" />
              Launch token
            </Link>
            {isAdmin && (
              <Link
                to="/launchpad/controls"
                className={`${secondaryButtonClass} inline-flex items-center gap-1.5`}
              >
                <Settings2 className="size-4" aria-hidden="true" />
                Controls
              </Link>
            )}
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Filter launches"
            className="flex flex-wrap gap-1 rounded-xl bg-wolf-surface p-1"
          >
            {FILTERS.map((option) => {
              const disabled = option.id === "mine" && !wallet.address;
              const count =
                option.id === "watchlist"
                  ? watchedCount
                  : option.id === "trending"
                    ? trendingCount
                    : null;
              const label = count !== null && count > 0 ? `${option.label} ${count}` : option.label;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={filter === option.id}
                  disabled={disabled}
                  onClick={() => selectFilter(option.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${filter === option.id ? "bg-wolf-red/20 text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <label htmlFor="market-sort" className="sr-only">
            Sort launches
          </label>
          <select
            id="market-sort"
            value={sort}
            disabled={filter === "trending"}
            onChange={(event) => setSort(event.target.value as MarketSort)}
            className="rounded-xl border border-wolf-border/40 bg-wolf-surface px-3 py-2 text-sm text-foreground focus:border-wolf-red/60 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          >
            {SORTS.map((option) => (
              <option key={option.id} value={option.id}>
                Sort: {option.label}
              </option>
            ))}
          </select>
          <div
            role="group"
            aria-label="Market display"
            className="flex rounded-xl border border-wolf-border/40 bg-wolf-surface p-1"
          >
            <button
              type="button"
              aria-label="Grid view"
              aria-pressed={viewMode === "grid"}
              onClick={() => setViewMode("grid")}
              className={`rounded-lg p-1.5 ${viewMode === "grid" ? "bg-wolf-red/20 text-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              <Grid2X2 className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Table view"
              aria-pressed={viewMode === "table"}
              onClick={() => setViewMode("table")}
              className={`rounded-lg p-1.5 ${viewMode === "table" ? "bg-wolf-red/20 text-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              <List className="size-4" aria-hidden="true" />
            </button>
          </div>
          <label htmlFor="market-search" className="sr-only">
            Search launches by token name, symbol, or address
          </label>
          <input
            id="market-search"
            type="search"
            value={search}
            onChange={(event) => changeSearch(event.target.value)}
            placeholder="Search tokens…"
            className="w-full rounded-xl border border-wolf-border/40 bg-wolf-surface px-3 py-2 text-sm text-foreground focus:border-wolf-red/60 focus:outline-none sm:w-64 md:w-72"
          />
        </div>

        {filter === "trending" && (
          <LaunchpadTrendingPanel tokens={launches} logos={logoByAddress} nativeUsd={nativeUsd} />
        )}

        {error && (
          <div className="mb-4">
            <Notice tone="error">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>Could not load launches from the factory.</span>
                <button
                  type="button"
                  onClick={() => void mutate()}
                  className={secondaryButtonClass}
                >
                  Retry
                </button>
              </div>
            </Notice>
          </div>
        )}

        {isLoading && !tokens && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {Array.from({ length: 12 }, (_, index) => (
              <Skeleton key={index} className="aspect-[3/4]" />
            ))}
          </div>
        )}

        {tokens && visible.length === 0 && (
          <Notice>
            {launches.length === 0
              ? "No bonding-curve tokens yet. Launch the first one."
              : filter === "watchlist"
                ? watchlistSynced
                  ? "Your watchlist is empty. Star any token to save it to your wallet."
                  : "No starred tokens yet. Connect your wallet to sync your watchlist across devices."
                : filter === "trending" && trendingCount === 0
                  ? loadingTradeWindows
                    ? "Loading 24-hour activity…"
                    : "No 24-hour price movement is available. Network activity data may be unavailable."
                  : "No launches match these filters."}
          </Notice>
        )}

        {shown.length > 0 &&
          (viewMode === "table" ? (
            <LaunchTokenTable
              tokens={shown}
              ranks={rankByAddress}
              logos={logoByAddress}
              watched={watchlist}
              onToggleWatch={(addr) => void toggleWatch(addr)}
              nativeUsd={nativeUsd}
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
              {shown.map((token) => (
                <LaunchTokenCard
                  key={token.token}
                  token={token}
                  rank={rankByAddress.get(token.token.toLowerCase()) ?? 0}
                  registryLogo={logoByAddress.get(token.token.toLowerCase()) ?? null}
                  isWatched={watchlist.has(token.token.toLowerCase())}
                  onToggleWatch={(addr) => void toggleWatch(addr)}
                  nativeUsd={nativeUsd}
                />
              ))}
            </div>
          ))}

        {(visible.length > limit || canLoadMore) && (
          <div className="mt-6 flex justify-center">
            <button
              type="button"
              disabled={isLoadingMore}
              onClick={() => {
                if (visible.length > limit) setLimit((current) => current + PAGE_SIZE);
                else if (canLoadMore) void loadMore();
              }}
              className={secondaryButtonClass}
            >
              {isLoadingMore
                ? "Loading launches…"
                : visible.length > limit
                  ? `Show more (${visible.length - limit} loaded)`
                  : "Load more launches"}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
