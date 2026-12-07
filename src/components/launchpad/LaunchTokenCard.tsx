import { Link } from '@tanstack/react-router';
import { Star, TrendingDown, TrendingUp } from 'lucide-react';
import type { LaunchTokenSummary } from '@/lib/launchpad/chain';
import { fmtUsd, fmtUsdCompact, shortAddress, weiToUsd } from '@/lib/launchpad/format';
import { Badge, FALLBACK_TOKEN_LOGO } from './ui';

interface LaunchTokenCardProps {
  token: LaunchTokenSummary;
  rank: number;
  registryLogo: string | null;
  isWatched: boolean;
  onToggleWatch: (address: string) => void;
  nativeUsd: number;
}

export default function LaunchTokenCard({ token, rank, registryLogo, isWatched, onToggleWatch, nativeUsd }: LaunchTokenCardProps) {
  const name = token.name ?? 'Unknown token';
  const symbol = token.symbol ? `$${token.symbol}` : '—';
  const status = token.graduated === null
    ? { tone: 'neutral' as const, label: 'Status unavailable' }
    : token.graduated
      ? { tone: 'graduated' as const, label: 'Graduated' }
      : token.graduationReady
        ? { tone: 'warn' as const, label: 'Ready' }
        : { tone: 'live' as const, label: 'Bonding' };
  const change = token.change24hPercent;
  const isUp = change !== null && change >= 0;
  const ChangeIcon = isUp ? TrendingUp : TrendingDown;
  const changeLabel = change === null ? '—' : `${isUp ? '+' : ''}${change.toFixed(2)}%`;
  const changeClass = change === null ? 'text-muted-foreground' : isUp ? 'text-emerald-400' : 'text-wolf-red';
  const marketCapText = fmtUsdCompact(weiToUsd(token.marketCapWei, nativeUsd));
  const priceText = fmtUsd(weiToUsd(token.priceWei, nativeUsd));

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl border border-wolf-border/40 bg-wolf-surface/50 transition-colors hover:border-wolf-red/50 focus-within:border-wolf-red/60">
      <Link
        to="/launchpad/$address"
        params={{ address: token.token }}
        search={{ initialBuy: '' }}
        aria-label={`Open ${name} (${symbol})`}
        className="absolute inset-0 z-10 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wolf-red"
      />

      <div className="relative aspect-square overflow-hidden bg-wolf-surface">
        <img
          src={registryLogo || FALLBACK_TOKEN_LOGO}
          alt={`${name} logo`}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1 py-0.5 font-mono text-[10px] font-bold text-white">
          #{rank}
        </span>
        <button
          type="button"
          onClick={() => onToggleWatch(token.token)}
          aria-pressed={isWatched}
          aria-label={isWatched ? `Remove ${name} from watchlist` : `Add ${name} to watchlist`}
          className="absolute right-1.5 top-1.5 z-20 flex h-6 w-6 items-center justify-center rounded bg-black/70 text-white transition-colors hover:text-wolf-pink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wolf-red"
        >
          <Star className={`h-3.5 w-3.5 ${isWatched ? 'fill-wolf-pink text-wolf-pink' : ''}`} aria-hidden="true" />
        </button>
        <div className="absolute bottom-1.5 left-1.5">
          <Badge tone={status.tone}>{status.label}</Badge>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-2.5 p-3">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-bold">{name}</h3>
          <p className="truncate font-mono text-[11px] text-muted-foreground">{symbol}</p>
        </div>

        <div className="rounded-lg bg-background/60 px-2.5 py-2">
          <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Market cap</p>
          <div className="mt-0.5 flex items-end justify-between gap-2">
            <p className="truncate font-mono text-lg font-black leading-tight">{marketCapText}</p>
            <span className={`flex shrink-0 items-center gap-0.5 font-mono text-[11px] font-semibold ${changeClass}`}>
              {change === null ? null : <ChangeIcon className="h-3 w-3" aria-hidden="true" />}
              {changeLabel}
            </span>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="min-w-0">
            <dt className="text-muted-foreground">Price</dt>
            <dd className="truncate font-mono">{priceText}</dd>
          </div>
          <div className="min-w-0 text-right">
            <dt className="text-muted-foreground">Trades 24h</dt>
            <dd className="font-mono">{token.trades24h ?? '—'}</dd>
          </div>
        </dl>

        <p className="mt-auto truncate font-mono text-[10px] text-muted-foreground">by {shortAddress(token.creator)}</p>
      </div>
    </article>
  );
}
