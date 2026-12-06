import { Link } from '@tanstack/react-router';
import { Star } from 'lucide-react';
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
  const progress = token.progress === null ? '—' : `${token.progress.toFixed(1)}%`;

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl border border-wolf-border/40 bg-wolf-surface/50 transition-colors hover:border-wolf-red/50 focus-within:border-wolf-red/60">
      <Link
        to="/launchpad/$address"
        params={{ address: token.token }}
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
        <span className="absolute left-2 top-2 rounded-md bg-black/70 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white">
          #{rank}
        </span>
        <button
          type="button"
          onClick={() => onToggleWatch(token.token)}
          aria-pressed={isWatched}
          aria-label={isWatched ? `Remove ${name} from watchlist` : `Add ${name} to watchlist`}
          className="absolute right-2 top-2 z-20 flex h-7 w-7 items-center justify-center rounded-md bg-black/70 text-white transition-colors hover:text-wolf-pink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wolf-red"
        >
          <Star className={`h-4 w-4 ${isWatched ? 'fill-wolf-pink text-wolf-pink' : ''}`} aria-hidden="true" />
        </button>
        <div className="absolute bottom-2 left-2">
          <Badge tone={status.tone}>{status.label}</Badge>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="flex min-w-0 items-baseline justify-between gap-2">
          <h3 className="truncate text-sm font-bold">{name}</h3>
          <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{symbol}</span>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[11px] uppercase tracking-wide text-muted-foreground">MC</span>
          <span className="truncate font-mono text-sm font-bold">{fmtCompactEth(token.marketCapWei)}</span>
        </div>

        <dl className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="min-w-0">
            <dt className="text-muted-foreground">Price</dt>
            <dd className="truncate font-mono">{fmtEth(token.priceWei, 8)}</dd>
          </div>
          <div className="min-w-0 text-right">
            <dt className="text-muted-foreground">Raised</dt>
            <dd className="truncate font-mono">{fmtEth(token.raisedWei, 4)}</dd>
          </div>
        </dl>

        <div className="mt-auto">
          <div className="mb-1 flex justify-between text-[11px] text-muted-foreground">
            <span>Progress</span>
            <span className="font-mono">{progress}</span>
          </div>
          <div
            role="progressbar"
            aria-label={`${name} bonding progress`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={token.progress ?? undefined}
            className="h-1 overflow-hidden rounded-full bg-wolf-border/40"
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-wolf-red to-wolf-pink transition-[width] duration-500"
              style={{ width: `${Math.max(0, Math.min(100, token.progress ?? 0))}%` }}
            />
          </div>
          <p className="mt-2 truncate font-mono text-[10px] text-muted-foreground">by {shortAddress(token.creator)}</p>
        </div>
      </div>
    </article>
  );
}
