import { Link } from "@tanstack/react-router";
import { ethers } from "ethers";
import { ArrowDownRight, ArrowUpRight, Flame, Zap } from "lucide-react";
import type { LaunchTokenSummary } from "@/lib/launchpad/chain";
import { fmtAmount } from "@/lib/launchpad/format";
import { FALLBACK_TOKEN_LOGO } from "./ui";

interface LaunchpadTrendingPanelProps {
  tokens: LaunchTokenSummary[];
  logos: Map<string, string>;
  nativeUsd: number;
}

function TrendList({
  title,
  tokens,
  logos,
  direction,
  nativeUsd,
}: {
  title: string;
  tokens: LaunchTokenSummary[];
  logos: Map<string, string>;
  direction: "up" | "down" | "active";
  nativeUsd: number;
}) {
  const Icon = direction === "down" ? ArrowDownRight : direction === "active" ? Zap : ArrowUpRight;
  return (
    <section className="min-w-0 rounded-xl border border-wolf-border/40 bg-wolf-surface/40 p-4">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <Icon
          aria-hidden="true"
          className={`size-4 ${direction === "down" ? "text-wolf-red" : "text-emerald-400"}`}
        />
        {title}
      </h3>
      {tokens.length ? (
        <ol className="flex flex-col">
          {tokens.slice(0, 5).map((token, index) => {
            const key = token.token.toLowerCase();
            const change = token.change24hPercent;
            return (
              <li key={token.token} className="border-t border-wolf-border/25 first:border-t-0">
                <Link
                  to="/launchpad/$address"
                  params={{ address: token.token }}
                  search={{ initialBuy: "" }}
                  className="flex items-center gap-2.5 rounded-lg py-2.5 transition-colors hover:bg-wolf-surface/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wolf-pink"
                >
                  <span className="w-4 shrink-0 text-center font-mono text-[10px] text-muted-foreground">
                    {index + 1}
                  </span>
                  <img
                    src={logos.get(key) || FALLBACK_TOKEN_LOGO}
                    alt=""
                    loading="lazy"
                    className="size-7 shrink-0 rounded-full object-cover"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold">
                      {token.name || token.symbol || "Unknown token"}
                    </span>
                    <span className="block truncate font-mono text-[10px] text-muted-foreground">
                      {token.symbol || "—"} ·{" "}
                      {token.marketCapWei && nativeUsd > 0
                        ? `$${fmtAmount(Number(ethers.utils.formatEther(token.marketCapWei)) * nativeUsd, 2)}`
                        : "USD unavailable"}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 font-mono text-[10px] font-semibold ${direction === "down" ? "text-wolf-red" : direction === "active" ? "text-foreground" : change === null ? "text-muted-foreground" : "text-emerald-400"}`}
                  >
                    {direction === "active"
                      ? `${token.trades24h ?? "—"} trades`
                      : change === null
                        ? "—"
                        : `${change >= 0 ? "+" : ""}${change.toFixed(2)}%`}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="py-5 text-center text-xs text-muted-foreground">
          No matching token data yet.
        </p>
      )}
    </section>
  );
}

export default function LaunchpadTrendingPanel({
  tokens,
  logos,
  nativeUsd,
}: LaunchpadTrendingPanelProps) {
  const measured = tokens.filter((token) => token.change24hPercent !== null);
  const gainers = [...measured]
    .filter((token) => (token.change24hPercent ?? 0) >= 0)
    .sort((a, b) => (b.change24hPercent ?? 0) - (a.change24hPercent ?? 0));
  const decliners = [...measured]
    .filter((token) => (token.change24hPercent ?? 0) < 0)
    .sort((a, b) => (a.change24hPercent ?? 0) - (b.change24hPercent ?? 0));
  const active = [...tokens].sort((a, b) => (b.trades24h ?? -1) - (a.trades24h ?? -1));
  const topMover = gainers[0];

  return (
    <section aria-labelledby="trending-heading" className="mb-5 flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Flame aria-hidden="true" className="size-5 text-wolf-pink" />
        <div>
          <h3 id="trending-heading" className="text-base font-bold">
            Trending now
          </h3>
          <p className="text-[11px] text-muted-foreground">
            Ranked using observed 24-hour price change and trade activity
          </p>
        </div>
      </div>
      {topMover ? (
        <Link
          to="/launchpad/$address"
          params={{ address: topMover.token }}
          search={{ initialBuy: "" }}
          className="flex flex-wrap items-center gap-3 rounded-xl border border-wolf-border/40 bg-wolf-surface/50 px-4 py-4 transition-colors hover:border-wolf-pink/50 sm:px-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wolf-pink"
        >
          <img
            src={logos.get(topMover.token.toLowerCase()) || FALLBACK_TOKEN_LOGO}
            alt=""
            className="size-11 rounded-xl border border-wolf-border/40 object-cover"
          />
          <div className="min-w-0 flex-1">
            <p className="mb-0.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-wolf-gold">
              <Flame aria-hidden="true" className="size-3" />
              Top mover
            </p>
            <p className="truncate text-sm font-bold">
              {topMover.name || topMover.symbol || "Unknown token"}{" "}
              <span className="font-mono text-xs font-normal text-muted-foreground">
                ${topMover.symbol || "—"}
              </span>
            </p>
            <p className="text-[11px] text-muted-foreground">
              {topMover.trades24h ?? 0} trades in the observed 24-hour window
            </p>
          </div>
          <span className="font-mono text-sm font-bold text-emerald-400">
            +{(topMover.change24hPercent ?? 0).toFixed(2)}%
          </span>
        </Link>
      ) : (
        <div className="rounded-xl border border-wolf-border/40 bg-wolf-surface/50 px-4 py-4 sm:px-5">
          <p className="text-sm text-muted-foreground">24-hour price data is not available yet.</p>
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-3">
        <TrendList
          title="Top gainers · 24h"
          tokens={gainers}
          logos={logos}
          direction="up"
          nativeUsd={nativeUsd}
        />
        <TrendList
          title="Top decliners · 24h"
          tokens={decliners}
          logos={logos}
          direction="down"
          nativeUsd={nativeUsd}
        />
        <TrendList
          title="Most traded · 24h"
          tokens={active}
          logos={logos}
          direction="active"
          nativeUsd={nativeUsd}
        />
      </div>
    </section>
  );
}
