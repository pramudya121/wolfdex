import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Star, TrendingDown, TrendingUp } from "lucide-react";
import type { LaunchTokenSummary } from "@/lib/launchpad/chain";
import { fmtUsd, fmtUsdCompact, shortAddress, weiToUsd } from "@/lib/launchpad/format";
import { Badge, FALLBACK_TOKEN_LOGO } from "./ui";

interface LaunchTokenCardProps {
  token: LaunchTokenSummary;
  rank: number;
  registryLogo: string | null;
  isWatched: boolean;
  onToggleWatch: (address: string) => void;
  nativeUsd: number;
}

export default function LaunchTokenCard({
  token,
  rank,
  registryLogo,
  isWatched,
  onToggleWatch,
  nativeUsd,
}: LaunchTokenCardProps) {
  const name = token.name ?? "Unknown token";
  const symbol = token.symbol ? `$${token.symbol}` : "—";
  const status =
    token.graduated === null
      ? { tone: "neutral" as const, label: "Status unavailable" }
      : token.graduated
        ? { tone: "graduated" as const, label: "Graduated" }
        : token.graduationReady
          ? { tone: "warn" as const, label: "Ready" }
          : { tone: "live" as const, label: "Bonding" };
  const change = token.change24hPercent;
  const isUp = change !== null && change >= 0;
  const ChangeIcon = isUp ? TrendingUp : TrendingDown;
  const changeLabel = change === null ? "—" : `${isUp ? "+" : ""}${change.toFixed(2)}%`;
  const changeClass =
    change === null ? "text-muted-foreground" : isUp ? "text-emerald-400" : "text-wolf-red";
  const marketCapText = fmtUsdCompact(weiToUsd(token.marketCapWei, nativeUsd));
  const priceText = fmtUsd(weiToUsd(token.priceWei, nativeUsd));
  const progress = token.progress === null ? null : Math.max(0, Math.min(100, token.progress));

  return (
    <article className="group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-wolf-border/50 bg-wolf-surface text-foreground transition-all duration-300 hover:-translate-y-1 hover:border-wolf-pink/50 hover:shadow-xl hover:shadow-wolf-pink/10 focus-within:border-wolf-pink/60">
      <Link
        to="/launchpad/$address"
        params={{ address: token.token }}
        search={{ initialBuy: "" }}
        aria-label={`Open ${name} (${symbol})`}
        className="absolute inset-0 z-10 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-wolf-pink"
      />

      <div className="relative aspect-[2/1] overflow-hidden bg-wolf-dark sm:aspect-[4/3]">
        <img
          src={registryLogo || FALLBACK_TOKEN_LOGO}
          alt={`${name} logo`}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-wolf-dark/90 via-transparent to-wolf-dark/40"
          aria-hidden="true"
        />
        <span className="absolute left-3 top-3 rounded-full border border-white/15 bg-wolf-dark/80 px-2.5 py-1 font-mono text-xs font-semibold text-white backdrop-blur-sm">
          #{rank}
        </span>
        <button
          type="button"
          onClick={() => onToggleWatch(token.token)}
          aria-pressed={isWatched}
          aria-label={isWatched ? `Remove ${name} from watchlist` : `Add ${name} to watchlist`}
          className="absolute right-3 top-3 z-20 flex size-11 items-center justify-center sm:size-9 rounded-full border border-white/15 bg-wolf-dark/80 text-white backdrop-blur-sm transition-colors hover:border-wolf-pink/70 hover:text-wolf-pink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wolf-pink"
        >
          <Star
            className={`size-4 ${isWatched ? "fill-wolf-pink text-wolf-pink" : ""}`}
            aria-hidden="true"
          />
        </button>
        <div className="absolute bottom-3 left-3">
          <Badge tone={status.tone}>{status.label}</Badge>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-4 p-4">
        <div className="flex min-w-0 items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate text-base font-bold leading-tight">{name}</h3>
            <p className="mt-1 truncate font-mono text-xs font-medium text-muted-foreground">
              {symbol}
            </p>
          </div>
          <ArrowUpRight
            className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-wolf-pink"
            aria-hidden="true"
          />
        </div>

        <div className="flex items-end justify-between gap-2 border-b border-wolf-border/40 pb-4">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Market cap</p>
            <p className="mt-1 truncate font-mono text-xl font-bold tracking-tight">
              {marketCapText}
            </p>
          </div>
          <span
            className={`flex shrink-0 items-center gap-1 pb-0.5 font-mono text-xs font-semibold ${changeClass}`}
            aria-label={`24 hour change: ${changeLabel}`}
          >
            {change === null ? null : <ChangeIcon className="size-3.5" aria-hidden="true" />}
            {changeLabel}
          </span>
        </div>

        <dl className="flex justify-between gap-3 text-sm sm:text-xs">
          <div className="min-w-0">
            <dt className="text-muted-foreground">Price</dt>
            <dd className="mt-1 truncate font-mono font-semibold">{priceText}</dd>
          </div>
          <div className="min-w-0 text-right">
            <dt className="text-muted-foreground">Trades 24h</dt>
            <dd className="mt-1 font-mono font-semibold">{token.trades24h ?? "—"}</dd>
          </div>
        </dl>

        <div className="mt-auto flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 text-sm sm:text-xs">
            <span className="text-muted-foreground">Bonding progress</span>
            <span className="font-mono font-semibold">
              {progress === null ? "—" : `${progress.toFixed(1)}%`}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label={`${name} bonding progress`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress ?? undefined}
            aria-valuetext={progress === null ? "Unavailable" : undefined}
            className="h-1.5 overflow-hidden rounded-full bg-wolf-border/50"
          >
            {progress !== null && (
              <div className="h-full rounded-full bg-wolf-pink" style={{ width: `${progress}%` }} />
            )}
          </div>
        </div>
        <p className="truncate border-t border-wolf-border/40 pt-3 text-xs text-muted-foreground">
          Created by{" "}
          <span className="font-mono text-foreground/80">{shortAddress(token.creator)}</span>
        </p>
      </div>
    </article>
  );
}
