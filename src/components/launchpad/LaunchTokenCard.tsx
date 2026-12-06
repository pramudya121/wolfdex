import { Link } from '@tanstack/react-router';
import { ethers } from 'ethers';
import { Star, TrendingDown, TrendingUp } from 'lucide-react';
import type { LaunchTokenSummary } from '@/lib/launchpad/chain';
import { fmtAmount, fmtCompactEth, fmtEth, shortAddress } from '@/lib/launchpad/format';
import { Badge, FALLBACK_TOKEN_LOGO, ProgressBar } from './ui';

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
  const progress = token.progress === null ? null : Math.max(0, Math.min(100, token.progress));
  const change = token.change24hPercent;
  const isUp = change !== null && change >= 0;
  const ChangeIcon = isUp ? TrendingUp : TrendingDown;
  const changeLabel = change === null ? '—' : `${isUp ? '+' : ''}${change.toFixed(2)}%`;
  const changeClass = change === null ? 'text-muted-foreground' : isUp ? 'text-emerald-400' : 'text-wolf-red';
  const nativePrice = token.priceWei ? Number(ethers.utils.formatUnits(token.priceWei, token.decimals)) : null;
  const priceUsd = nativePrice !== null && nativeUsd > 0 ? nativePrice * nativeUsd : null;
  const nativeMarketCap = token.marketCapWei ? Number(ethers.utils.formatEther(token.marketCapWei)) : null;
  const marketCapUsd = nativeMarketCap !== null && nativeUsd > 0 ? nativeMarketCap * nativeUsd : null;

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-lg border border-wolf-border/40 bg-wolf-surface/50 transition-colors hover:border-wolf-red/50 focus-within:border-wolf-red/60">
      <Link
        to="/launchpad/$address"
        params={{ address: token.token }}
        search={{ initialBuy: '' }}
        aria-label={`Open ${name} (${symbol})`}
        className="absolute inset-0 z-10 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wolf-red"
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

      <div className="flex flex-1 flex-col gap-1.5 p-2.5">
        <div className="flex min-w-0 items-baseline justify-between gap-2">
          <h3 className="truncate text-[13px] font-bold">{name}</h3>
          <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{symbol}</span>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate font-mono text-[13px] font-bold">{marketCapUsd !== null ? `$${fmtAmount(marketCapUsd, 2)}` : 'USD unavailable'}</span>
          <span className={`flex shrink-0 items-center gap-0.5 font-mono text-[11px] ${changeClass}`}>
            {change === null ? null : <ChangeIcon className="h-3 w-3" aria-hidden="true" />}
            {changeLabel}
          </span>
        </div>

        <dl className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
          <div className="min-w-0 truncate">
            <dt className="sr-only">Price</dt>
            <dd className="truncate font-mono">{priceUsd !== null ? `$${fmtAmount(priceUsd, 8)} USD` : 'USD unavailable'}</dd>
            <dd className="truncate font-mono text-[9px]">{fmtEth(token.priceWei, 8)}</dd>
          </div>
          <div className="shrink-0">
            <dt className="inline">Trades 24h </dt>
            <dd className="inline font-mono text-foreground">{token.trades24h ?? '—'}</dd>
          </div>
        </dl>

        <div className="mt-auto pt-1">
          <ProgressBar value={progress} label={`${name} bonding progress`} />
          <div className="mt-1.5 flex justify-between gap-2 text-[10px] text-muted-foreground">
            <span className="truncate font-mono">by {shortAddress(token.creator)}</span>
          </div>
        </div>
      </div>
    </article>
  );
}
