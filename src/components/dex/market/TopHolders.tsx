import { ethers } from "ethers";
import type { TokenHolder } from "@/hooks/useTokenHolders";

export default function TopHolders({
  holders,
  loading,
  error,
  symbol,
  decimals,
  onRefresh,
}: {
  holders: TokenHolder[];
  loading: boolean;
  error: string | null;
  symbol: string;
  decimals: number;
  onRefresh: () => void;
}) {
  return (
    <section className="wolf-card rounded-3xl p-4 sm:p-5" aria-labelledby="top-holders-heading">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 id="top-holders-heading" className="text-sm font-bold">
            Top holders · {symbol}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Explorer-indexed balances, cached in Supabase
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="rounded-lg border border-wolf-border/40 bg-wolf-surface px-3 py-1.5 text-xs transition-colors hover:bg-wolf-surface-hover disabled:opacity-50"
        >
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {error && (
        <p role="status" className="py-4 text-center text-xs text-wolf-red">
          {error}
        </p>
      )}
      {!error && holders.length === 0 && (
        <p className="py-6 text-center text-xs text-muted-foreground">
          {loading
            ? "Loading verified holder snapshot…"
            : "No indexed holder snapshot is available yet."}
        </p>
      )}
      {holders.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-[10px] uppercase tracking-wider text-muted-foreground">
                <th scope="col" className="py-2 text-left font-semibold">
                  Rank
                </th>
                <th scope="col" className="py-2 text-left font-semibold">
                  Wallet
                </th>
                <th scope="col" className="py-2 text-right font-semibold">
                  Balance
                </th>
              </tr>
            </thead>
            <tbody>
              {holders.map((holder) => {
                let balance = "—";
                try {
                  balance = Number(
                    ethers.utils.formatUnits(holder.balanceRaw, decimals),
                  ).toLocaleString(undefined, { maximumFractionDigits: 4 });
                } catch {
                  balance = "—";
                }
                return (
                  <tr key={holder.address} className="border-t border-wolf-border/20">
                    <td className="py-2.5 text-muted-foreground">{holder.rank}</td>
                    <td className="py-2.5 font-mono" title={holder.address}>
                      {holder.address.slice(0, 8)}…{holder.address.slice(-6)}
                    </td>
                    <td className="py-2.5 text-right font-mono">
                      {balance} {symbol}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
