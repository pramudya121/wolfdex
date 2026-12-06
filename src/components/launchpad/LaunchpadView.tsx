import { useCallback, useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import type { BigNumber } from 'ethers';
import { Plus, Settings2, X } from 'lucide-react';
import TextGenerateEffect from '@/components/dex/ui/TextGenerateEffect';
import { useDexContext } from '@/context/DexContext';
import { useFactoryInfo, useLaunchpadTokens } from '@/hooks/useLaunchpad';
import { useLaunchpadRegistry } from '@/hooks/useLaunchpadRegistry';
import type { LaunchTokenSummary } from '@/lib/launchpad/chain';
import { fmtEth, sameAddress } from '@/lib/launchpad/format';
import CreateTokenPanel from './CreateTokenPanel';
import LaunchTokenCard from './LaunchTokenCard';
import { Notice, Skeleton, Stat, secondaryButtonClass } from './ui';

type MarketFilter = 'all' | 'bonding' | 'graduated' | 'watchlist' | 'mine';
type MarketSort = 'marketCap' | 'raised' | 'progress' | 'newest';

const FILTERS: Array<{ id: MarketFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'bonding', label: 'Bonding' },
  { id: 'graduated', label: 'Graduated' },
  { id: 'watchlist', label: 'Watchlist' },
  { id: 'mine', label: 'My launches' },
];

const SORTS: Array<{ id: MarketSort; label: string }> = [
  { id: 'marketCap', label: 'Market cap' },
  { id: 'raised', label: 'Raised' },
  { id: 'progress', label: 'Progress' },
  { id: 'newest', label: 'Newest' },
];

const PAGE_SIZE = 24;

/** Larger values first; missing values sink to the end. */
function byDescending(a: BigNumber | null, b: BigNumber | null): number {
  if (!a || !b) return a ? -1 : b ? 1 : 0;
  if (a.eq(b)) return 0;
  return a.gt(b) ? -1 : 1;
}

function sortLaunches(launches: LaunchTokenSummary[], sort: MarketSort): LaunchTokenSummary[] {
  switch (sort) {
    case 'marketCap':
      return [...launches].sort((a, b) => byDescending(a.marketCapWei, b.marketCapWei));
    case 'raised':
      return [...launches].sort((a, b) => byDescending(a.raisedWei, b.raisedWei));
    case 'progress':
      return [...launches].sort((a, b) => (b.progress ?? -1) - (a.progress ?? -1));
    case 'newest':
      return launches;
  }
}

export default function LaunchpadView() {
  const { wallet } = useDexContext();
  const { data: tokens, error, isLoading, mutate } = useLaunchpadTokens();
  const { data: factory } = useFactoryInfo();
  const { tokens: registryTokens } = useLaunchpadRegistry();
  const [createOpen, setCreateOpen] = useState(false);
  const [filter, setFilter] = useState<MarketFilter>('all');
  const [sort, setSort] = useState<MarketSort>('marketCap');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [watchlist, setWatchlist] = useState<ReadonlySet<string>>(() => new Set());

  const launches = useMemo(() => tokens ?? [], [tokens]);
  const logoByAddress = useMemo(
    () => new Map(registryTokens.map((r) => [r.address.toLowerCase(), r.logo_url])),
    [registryTokens],
  );
  const rankByAddress = useMemo(
    () => new Map(sortLaunches(launches, 'marketCap').map((t, index) => [t.token.toLowerCase(), index + 1])),
    [launches],
  );
  const graduatedCount = launches.filter((t) => t.graduated).length;
  const myLaunchCount = wallet.address ? launches.filter((t) => sameAddress(t.creator, wallet.address)).length : null;
  const watchedCount = launches.filter((t) => watchlist.has(t.token.toLowerCase())).length;

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    const matches = launches.filter((t) => {
      if (filter === 'bonding' && t.graduated) return false;
      if (filter === 'graduated' && !t.graduated) return false;
      if (filter === 'watchlist' && !watchlist.has(t.token.toLowerCase())) return false;
      if (filter === 'mine' && !sameAddress(t.creator, wallet.address)) return false;
      if (!query) return true;
      return [t.token, t.name, t.symbol].some((field) => field?.toLowerCase().includes(query));
    });
    return sortLaunches(matches, sort);
  }, [launches, filter, sort, search, watchlist, wallet.address]);

  const shown = visible.slice(0, limit);

  const selectFilter = (next: MarketFilter) => {
    setFilter(next);
    setLimit(PAGE_SIZE);
  };

  const changeSearch = (value: string) => {
    setSearch(value);
    setLimit(PAGE_SIZE);
  };

  const toggleWatch = useCallback((address: string) => {
    setWatchlist((previous) => {
      const key = address.toLowerCase();
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const handleLaunched = () => {
    setCreateOpen(false);
    void mutate();
  };

  return (
    <div className="relative mx-auto max-w-7xl px-4 pt-6 pb-20">
      <header className="text-center mb-10 relative">
        <div className="spotlight w-[600px] h-[260px] -top-10 left-1/2 -translate-x-1/2 pointer-events-none" aria-hidden="true" />
        <h1 className="text-4xl sm:text-5xl font-black wolf-gradient-text mb-3 relative z-10">
          <TextGenerateEffect text="Bonding Curve Launchpad" />
        </h1>
        <p className="text-muted-foreground max-w-xl mx-auto relative z-10">
          <TextGenerateEffect text="Launch a token on a bonding curve, trade it instantly, and follow it to graduation." delay={0.3} />
        </p>
      </header>

      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
        <Stat label="Launches" value={String(factory?.allTokensLength ?? launches.length)} />
        <Stat label="Graduated" value={String(graduatedCount)} hint="Among the latest launches" />
        <Stat label="Your launches" value={myLaunchCount === null ? 'Connect wallet' : String(myLaunchCount)} />
        <Stat label="Creation fee" value={fmtEth(factory?.creationFee ?? null, 4)} />
      </dl>

      {createOpen && (
        <div id="create-token-panel" className="relative mx-auto mb-10 max-w-2xl">
          <button
            type="button"
            onClick={() => setCreateOpen(false)}
            aria-label="Close launch form"
            className="absolute right-4 top-4 z-10 rounded-lg p-1.5 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
          <CreateTokenPanel onLaunched={handleLaunched} />
        </div>
      )}

      <section aria-labelledby="market-heading" className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
          <div>
            <h2 id="market-heading" className="text-xl font-bold">
              Market
            </h2>
            <p className="text-xs text-muted-foreground">
              {visible.length} of {launches.length} launches · ranked by market cap
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-expanded={createOpen}
              aria-controls="create-token-panel"
              onClick={() => setCreateOpen((open) => !open)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold bg-gradient-to-r from-wolf-red to-wolf-pink text-white transition-opacity hover:opacity-90"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Launch token
            </button>
            <Link to="/launchpad/controls" className={`${secondaryButtonClass} inline-flex items-center gap-1.5`}>
              <Settings2 className="h-4 w-4" aria-hidden="true" />
              Controls
            </Link>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 mb-4">
          <div role="group" aria-label="Filter launches" className="flex flex-wrap gap-1 p-1 rounded-xl bg-wolf-surface">
            {FILTERS.map((option) => {
              const disabled = option.id === 'mine' && !wallet.address;
              const label = option.id === 'watchlist' && watchedCount > 0 ? `${option.label} ${watchedCount}` : option.label;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={filter === option.id}
                  disabled={disabled}
                  onClick={() => selectFilter(option.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                    filter === option.id ? 'bg-wolf-red/20 text-foreground' : 'text-muted-foreground hover:text-foreground'
                  }`}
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
            onChange={(event) => setSort(event.target.value as MarketSort)}
            className="px-3 py-2 rounded-xl bg-wolf-surface border border-wolf-border/40 focus:border-wolf-red/60 focus:outline-none text-sm"
          >
            {SORTS.map((option) => (
              <option key={option.id} value={option.id}>
                Sort: {option.label}
              </option>
            ))}
          </select>

          <label htmlFor="market-search" className="sr-only">
            Search launches
          </label>
          <input
            id="market-search"
            type="search"
            value={search}
            onChange={(event) => changeSearch(event.target.value)}
            placeholder="Search name, symbol, or address"
            className="flex-1 min-w-[180px] px-3 py-2 rounded-xl bg-wolf-surface border border-wolf-border/40 focus:border-wolf-red/60 focus:outline-none text-sm"
          />
        </div>

        {error && (
          <div className="mb-4">
            <Notice tone="error">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>Could not load launches from the factory.</span>
                <button type="button" onClick={() => void mutate()} className={secondaryButtonClass}>
                  Retry
                </button>
              </div>
            </Notice>
          </div>
        )}

        {isLoading && !tokens && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {Array.from({ length: 12 }, (_, index) => (
              <Skeleton key={index} className="aspect-[3/4]" />
            ))}
          </div>
        )}

        {tokens && visible.length === 0 && (
          <Notice>{launches.length === 0 ? 'No bonding-curve tokens yet. Launch the first one.' : 'No launches match these filters.'}</Notice>
        )}

        {shown.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {shown.map((token) => (
              <LaunchTokenCard
                key={token.token}
                token={token}
                rank={rankByAddress.get(token.token.toLowerCase()) ?? 0}
                registryLogo={logoByAddress.get(token.token.toLowerCase()) ?? null}
                isWatched={watchlist.has(token.token.toLowerCase())}
                onToggleWatch={toggleWatch}
              />
            ))}
          </div>
        )}

        {visible.length > limit && (
          <div className="mt-6 flex justify-center">
            <button type="button" onClick={() => setLimit((current) => current + PAGE_SIZE)} className={secondaryButtonClass}>
              Show more ({visible.length - limit} left)
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
