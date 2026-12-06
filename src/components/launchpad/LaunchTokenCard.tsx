import { Link } from '@tanstack/react-router';
import { Star, TrendingDown, TrendingUp } from 'lucide-react';
import type { LaunchTokenSummary } from '@/lib/launchpad/chain';
import { fmtCompactEth, fmtEth, shortAddress } from '@/lib/launchpad/format';
import { Badge, FALLBACK_TOKEN_LOGO } from './ui';

interface LaunchTokenCardProps {
  token: LaunchTokenSummary;
  rank: number;
  registryLogo: string | null;
  isWatched: boolean;
  onToggleWatch: (address: string) => void;
}

export default function LaunchTokenCard({ token, rank, registryLogo, isWatched, onToggleWatch }: LaunchTokenCardProps) {
  const name = token.name ?? 'Unknown token';
  const symbol = token.symbol ? `$${token.symbol}` : '—';
  const status = token.graduated
    ? { tone: 'graduated' as const, label: 'Graduated' }
    : token.graduationReady
      ? { tone: 'warn' as const, label: 'Ready' }
      : { tone: 'live' as const, label: 'Bonding' };
  const progress = token.progress === null ? 0 : Math.max(0, Math.min(100, token.progress));
  const change = token.change24hPercent;
  const isUp = change !== null && change >= 0;
  const ChangeIcon = isUp ? TrendingUp : TrendingDown;
  const changeLabel = change === null ? '—' : `${isUp ? '+' : ''}${change.toFixed(2)}%`;
  const changeClass = change === null ? 'text-muted-foreground' : isUp ? 'text-emerald-400' : 'text-wolf-red';

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-lg border border-wolf-border/40 bg-wolf-surface/50 transition-colors hover:border-wolf-red/50 focus-within:border-wolf-red/60">
      <Link
        to="/launchpad/$address"
        params={{ address: token.token }}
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
          <span className="truncate font-mono text-[13px] font-bold">{fmtCompactEth(token.marketCapWei)}</span>
          <span className={`flex shrink-0 items-center gap-0.5 font-mono text-[11px] ${changeClass}`}>
            {change === null ? null : <ChangeIcon className="h-3 w-3" aria-hidden="true" />}
            {changeLabel}
          </span>
        </div>

        <dl className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
          <div className="min-w-0 truncate">
            <dt className="sr-only">Price</dt>
            <dd className="truncate font-mono">{fmtEth(token.priceWei, 8)}</dd>
          </div>
          <div className="shrink-0">
            <dt className="inline">Trades 24h </dt>
            <dd className="inline font-mono text-foreground">{token.trades24h ?? '—'}</dd>
          </div>
        </dl>

        <div className="mt-auto pt-1">
          <div
            role="progressbar"
            aria-label={`${name} bonding progress`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="h-1 overflow-hidden rounded-full bg-wolf-border/40"
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-wolf-red to-wolf-pink transition-[width] duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="mt-1.5 flex justify-between gap-2 text-[10px] text-muted-foreground">
            <span className="truncate font-mono">by {shortAddress(token.creator)}</span>
            <span className="shrink-0 font-mono">{progress.toFixed(1)}%</span>
          </div>
        </div>
      </div>
    </article>
  );
}
