import { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Settings2 } from 'lucide-react';
import TextGenerateEffect from '@/components/dex/ui/TextGenerateEffect';
import { useDexContext } from '@/context/DexContext';
import { useFactoryInfo, useLaunchpadTokens } from '@/hooks/useLaunchpad';
import { useLaunchpadRegistry } from '@/hooks/useLaunchpadRegistry';
import { fmtEth, sameAddress } from '@/lib/launchpad/format';
import CreateTokenPanel from './CreateTokenPanel';
import LaunchTokenCard from './LaunchTokenCard';
import { Notice, Skeleton, Stat, secondaryButtonClass } from './ui';

type MarketFilter = 'all' | 'bonding' | 'graduated';

const FILTERS: Array<{ id: MarketFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'bonding', label: 'Bonding' },
  { id: 'graduated', label: 'Graduated' },
];

export default function LaunchpadView() {
  const { wallet } = useDexContext();
  const { data: tokens, error, isLoading, mutate } = useLaunchpadTokens();
  const { data: factory } = useFactoryInfo();
  const { tokens: registryTokens } = useLaunchpadRegistry();
  const [filter, setFilter] = useState<MarketFilter>('all');
  const [search, setSearch] = useState('');
  const [onlyMine, setOnlyMine] = useState(false);

  const launches = useMemo(() => tokens ?? [], [tokens]);
  const logoByAddress = useMemo(
    () => new Map(registryTokens.map((r) => [r.address.toLowerCase(), r.logo_url])),
    [registryTokens],
  );
  const graduatedCount = launches.filter((t) => t.graduated).length;
  const myLaunchCount = wallet.address ? launches.filter((t) => sameAddress(t.creator, wallet.address)).length : null;

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return launches.filter((t) => {
      if (filter === 'bonding' && t.graduated) return false;
      if (filter === 'graduated' && !t.graduated) return false;
      if (onlyMine && !sameAddress(t.creator, wallet.address)) return false;
      if (!query) return true;
      return [t.token, t.name, t.symbol].some((field) => field?.toLowerCase().includes(query));
    });
  }, [launches, filter, onlyMine, search, wallet.address]);

  return (
    <div className="relative max-w-6xl mx-auto px-4 pt-6 pb-20">
      <header className="text-center mb-10 relative">
        <div className="spotlight w-[600px] h-[260px] -top-10 left-1/2 -translate-x-1/2 pointer-events-none" aria-hidden="true" />
        <h1 className="text-4xl sm:text-5xl font-black wolf-gradient-text mb-3 relative z-10">
          <TextGenerateEffect text="Bonding Curve Launchpad" />
        </h1>
        <p className="text-muted-foreground max-w-xl mx-auto relative z-10">
          <TextGenerateEffect text="Launch a token on a bonding curve, trade it instantly, and follow it to graduation." delay={0.3} />
        </p>
      </header>

      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        <Stat label="Launches" value={String(factory?.allTokensLength ?? launches.length)} />
        <Stat label="Graduated" value={String(graduatedCount)} hint="Among the latest launches" />
        <Stat label="Your launches" value={myLaunchCount === null ? 'Connect wallet' : String(myLaunchCount)} />
        <Stat label="Creation fee" value={fmtEth(factory?.creationFee ?? null, 4)} />
      </dl>

      <div className="grid lg:grid-cols-5 gap-6 items-start">
        <div className="lg:col-span-2 lg:sticky lg:top-24 min-w-0">
          <CreateTokenPanel onLaunched={() => void mutate()} />
        </div>

        <section aria-labelledby="market-heading" className="lg:col-span-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 id="market-heading" className="text-xl font-bold">
              Market
            </h2>
            <Link to="/launchpad/controls" className={`${secondaryButtonClass} inline-flex items-center gap-1.5`}>
              <Settings2 className="h-4 w-4" aria-hidden="true" />
              Controls
            </Link>
          </div>

          <div className="flex flex-wrap gap-2 items-center mb-4">
            <div role="group" aria-label="Filter launches" className="flex gap-1 p-1 rounded-xl bg-wolf-surface">
              {FILTERS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={filter === option.id}
                  onClick={() => setFilter(option.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    filter === option.id ? 'bg-wolf-red/20 text-foreground' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-pressed={onlyMine}
              disabled={!wallet.address}
              onClick={() => setOnlyMine((value) => !value)}
              className={secondaryButtonClass}
            >
              My launches
            </button>
            <label htmlFor="market-search" className="sr-only">
              Search launches
            </label>
            <input
              id="market-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name, symbol, or address"
              className="flex-1 min-w-[160px] px-3 py-2 rounded-xl bg-wolf-surface border border-wolf-border/40 focus:border-wolf-red/60 focus:outline-none text-sm"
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
            <div className="grid sm:grid-cols-2 gap-4">
              {Array.from({ length: 4 }, (_, index) => (
                <Skeleton key={index} className="h-64" />
              ))}
            </div>
          )}

          {tokens && visible.length === 0 && (
            <Notice>{launches.length === 0 ? 'No bonding-curve tokens yet. Launch the first one.' : 'No launches match these filters.'}</Notice>
          )}

          {visible.length > 0 && (
            <div className="grid sm:grid-cols-2 gap-4">
              {visible.map((token) => (
                <LaunchTokenCard
                  key={token.token}
                  token={token}
                  registryLogo={logoByAddress.get(token.token.toLowerCase()) ?? null}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
