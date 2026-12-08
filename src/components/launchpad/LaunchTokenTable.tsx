import { Link } from "@tanstack/react-router";
import { ethers } from "ethers";
import { Star, TrendingDown, TrendingUp } from "lucide-react";
import type { LaunchTokenSummary } from "@/lib/launchpad/chain";
import { fmtAmount, fmtCompactEth, fmtEth, shortAddress } from "@/lib/launchpad/format";
import { FALLBACK_TOKEN_LOGO } from "./ui";

interface LaunchTokenTableProps {
  tokens: LaunchTokenSummary[];
  ranks: Map<string, number>;
  logos: Map<string, string>;
  watched: ReadonlySet<string>;
  onToggleWatch: (address: string) => void;
  nativeUsd: number;
}

const columns = [
  "#",
  "Coin",
  "Market cap · USD",
  "Price · USD",
  "24h trades",
  "Curve progress",
  "24h change",
  "Watchlist",
];

export default function LaunchTokenTable({
  tokens,
  ranks,
  logos,
  watched,
  onToggleWatch,
  nativeUsd,
}: LaunchTokenTableProps) {
  return (
    <div className="overflow-x-auto rounded-xl border border-wolf-border/40 bg-wolf-surface/40">
      <table className="w-full min-w-[920px] border-collapse text-left text-xs">
        <caption className="sr-only">
          Launchpad tokens, market metrics, and watchlist controls
        </caption>
        <thead className="bg-wolf-surface/80 text-[10px] uppercase tracking-wide text-muted-foreground">
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col" className="whitespace-nowrap px-3 py-3 font-semibold">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tokens.map((token) => {
            const key = token.token.toLowerCase();
            const name = token.name ?? "Unknown token";
            const symbol = token.symbol ? `$${token.symbol}` : "—";
            const change = token.change24hPercent;
            const positive = (change ?? 0) >= 0;
            const progress =
              token.progress === null ? null : Math.max(0, Math.min(100, token.progress));
            const nativePrice = token.priceWei
              ? Number(ethers.utils.formatUnits(token.priceWei, token.decimals))
              : null;
            const priceUsd = nativePrice !== null && nativeUsd > 0 ? nativePrice * nativeUsd : null;
            const nativeMarketCap = token.marketCapWei
              ? Number(ethers.utils.formatEther(token.marketCapWei))
              : null;
            const marketCapUsd =
              nativeMarketCap !== null && nativeUsd > 0 ? nativeMarketCap * nativeUsd : null;
            const isWatched = watched.has(key);
            return (
              <tr
                key={token.token}
                className="border-t border-wolf-border/30 transition-colors hover:bg-wolf-surface/70"
              >
                <td className="px-3 py-3 font-mono text-muted-foreground">
                  {ranks.get(key) ?? "—"}
                </td>
                <td className="min-w-48 px-3 py-2.5">
                  <Link
                    to="/launchpad/$address"
                    params={{ address: token.token }}
                    search={{ initialBuy: "" }}
                    className="flex min-w-0 items-center gap-2.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wolf-red"
                  >
                    <img
                      src={logos.get(key) || FALLBACK_TOKEN_LOGO}
                      alt=""
                      loading="lazy"
                      className="size-8 shrink-0 rounded-lg border border-wolf-border/40 object-cover"
                    />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-foreground">{name}</span>
                      <span className="block truncate font-mono text-[10px] text-muted-foreground">
                        {symbol} · {shortAddress(token.token)}
                      </span>
                    </span>
                  </Link>
                </td>
                <td className="whitespace-nowrap px-3 py-3 font-mono font-semibold">
                  <div>
                    {marketCapUsd !== null ? `$${fmtAmount(marketCapUsd, 2)}` : "USD unavailable"}
                  </div>
                  <div className="text-[10px] font-normal text-muted-foreground">
                    {fmtCompactEth(token.marketCapWei)}
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-3 font-mono">
                  <div>
                    {priceUsd !== null ? `$${fmtAmount(priceUsd, 8)} USD` : "USD unavailable"}
                  </div>
                  <div className="text-[10px] text-muted-foreground">
                    {fmtEth(token.priceWei, 8)}
                  </div>
                </td>
                <td className="px-3 py-3 font-mono">{token.trades24h ?? "—"}</td>
                <td className="min-w-36 px-3 py-3">
                  <div className="flex items-center gap-2">
                    <div
                      className="h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-wolf-border/40"
                      role="progressbar"
                      aria-label={`${name} curve progress`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={progress ?? undefined}
                    >
                      <div
                        className="h-full rounded-full bg-emerald-400"
                        style={{ width: `${progress ?? 0}%` }}
                      />
                    </div>
                    <span className="w-14 text-right font-mono text-[10px]">
                      {progress === null ? "—" : `${progress.toFixed(2)}%`}
                    </span>
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-3">
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-1.5 py-1 font-mono text-[10px] ${change === null ? "bg-wolf-surface text-muted-foreground" : positive ? "bg-emerald-500/10 text-emerald-400" : "bg-wolf-red/10 text-wolf-red"}`}
                  >
                    {change === null ? (
                      "—"
                    ) : (
                      <>
                        {positive ? (
                          <TrendingUp aria-hidden="true" className="size-3" />
                        ) : (
                          <TrendingDown aria-hidden="true" className="size-3" />
                        )}
                        {positive ? "+" : ""}
                        {change.toFixed(2)}%
                      </>
                    )}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-center">
                  <button
                    type="button"
                    aria-pressed={isWatched}
                    aria-label={
                      isWatched ? `Remove ${name} from watchlist` : `Add ${name} to watchlist`
                    }
                    onClick={() => onToggleWatch(token.token)}
                    className="rounded p-1.5 text-muted-foreground transition-colors hover:text-wolf-pink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wolf-red"
                  >
                    <Star
                      aria-hidden="true"
                      className={`size-4 ${isWatched ? "fill-wolf-pink text-wolf-pink" : ""}`}
                    />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
