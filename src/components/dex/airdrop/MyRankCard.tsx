import { useState } from "react";
import { Check, Copy, Crown, ExternalLink, Flame, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { formatAirdropPoints } from "@/lib/airdrop";
import type { AirdropLeaderboardEntry } from "@/lib/airdrop.functions";
import { openWalletModal } from "@/lib/openWallet";
import { WolfSkeleton } from "../ui/WolfSkeleton";
import { WalletAvatar, shortAddress } from "./WalletAvatar";

interface MyRankCardProps {
  wallet: string | null;
  entry: AirdropLeaderboardEntry | null;
  participants: number;
  multiplier: number;
  loading: boolean;
  unavailable: boolean;
}

export function MyRankCard({
  wallet,
  entry,
  participants,
  multiplier,
  loading,
  unavailable,
}: MyRankCardProps) {
  const [copied, setCopied] = useState(false);

  if (!wallet) {
    return (
      <div className="wolf-glass flex flex-col items-start gap-4 rounded-3xl p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Your rank</p>
          <p className="mt-1 text-sm text-foreground">
            Connect your wallet to see where you stand.
          </p>
        </div>
        <button
          type="button"
          onClick={openWalletModal}
          className="wolf-btn-primary wolf-focus-ring rounded-xl px-5 py-2.5 text-sm font-semibold"
        >
          Connect wallet
        </button>
      </div>
    );
  }

  if (loading) return <WolfSkeleton flat className="h-32 w-full rounded-3xl" />;

  const ranked = !!entry;
  const percentile =
    entry && participants > 0 ? Math.max(1, Math.ceil((entry.rank / participants) * 100)) : null;
  const gap = entry?.pointsAhead != null ? entry.pointsAhead - entry.totalPoints + 1 : null;
  const gapProgress =
    entry?.pointsAhead != null && entry.pointsAhead > 0
      ? Math.min(100, (entry.totalPoints / entry.pointsAhead) * 100)
      : 100;

  const shareText = entry
    ? `I'm ranked #${entry.rank} on the @WolfDex Airdrop Leaderboard with ${entry.totalPoints} verified points, ${entry.activeDays} active ${entry.activeDays === 1 ? "day" : "days"}, and a ${entry.streakDays}d streak.`
    : "";
  const shareUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`;

  const handleCopyRank = async () => {
    if (!shareText) return;
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      toast.success("Rank summary copied");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy rank summary");
    }
  };

  return (
    <div className="wolf-glass wolf-gradient-border relative overflow-hidden rounded-3xl p-5 sm:p-6">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-4">
          <WalletAvatar wallet={wallet} className="size-14 border-2 border-wolf-pink/50 text-sm" />
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              Your rank
            </p>
            <p className="mt-0.5 flex items-baseline gap-2">
              <span className="wolf-gradient-text text-4xl font-black leading-none tabular-nums sm:text-5xl">
                {ranked ? `#${entry.rank}` : "—"}
              </span>
              {percentile !== null ? (
                <span className="rounded-full border border-wolf-gold/40 bg-wolf-gold/10 px-2 py-0.5 text-[11px] font-bold text-wolf-gold">
                  Top {percentile}%
                </span>
              ) : null}
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-xs text-muted-foreground">
              {shortAddress(wallet)}
              {multiplier > 1 ? (
                <span className="inline-flex items-center gap-0.5 rounded-md border border-wolf-gold/40 bg-wolf-gold/10 px-1.5 py-0.5 font-sans text-[10px] font-bold text-wolf-gold">
                  <Crown aria-hidden="true" className="size-3" />
                  OG {multiplier}×
                </span>
              ) : null}
            </p>
          </div>
        </div>

        <div className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-4 sm:border-l sm:border-wolf-border/30 sm:pl-6">
          <Stat label="Points" value={entry ? formatAirdropPoints(entry.totalPoints) : "—"} />
          <Stat label="Active days" value={entry?.activeDays ?? "—"} />
          <Stat
            label="Streak"
            value={
              entry ? (
                <span className="inline-flex items-center gap-1">
                  {entry.streakDays > 0 ? (
                    <Flame aria-hidden="true" className="size-4 text-wolf-gold" />
                  ) : null}
                  {entry.streakDays}d
                </span>
              ) : (
                "—"
              )
            }
          />
          <Stat label="Today" value={entry ? `+${formatAirdropPoints(entry.todayPoints)}` : "—"} />
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-3 border-t border-wolf-border/30 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          {unavailable ? (
            <p className="text-xs text-muted-foreground">
              Live ranking is offline right now. Try refreshing in a moment.
            </p>
          ) : !ranked ? (
            <p className="text-xs text-muted-foreground">
              Unranked — verify any task above to join the leaderboard.
            </p>
          ) : gap === null ? (
            <p className="inline-flex items-center gap-2 text-xs font-semibold text-wolf-gold">
              <TrendingUp aria-hidden="true" className="size-3.5" />
              You are the Alpha. Keep hunting daily to hold the crown.
            </p>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <TrendingUp aria-hidden="true" className="size-3.5 text-wolf-pink" />
                  <span>
                    <span className="font-bold text-foreground">{formatAirdropPoints(gap)}</span>{" "}
                    {gap === 1 ? "point" : "points"} to overtake #{entry.rank - 1}
                  </span>
                </span>
                <span className="tabular-nums text-muted-foreground">
                  {formatAirdropPoints(entry.totalPoints)} /{" "}
                  {entry.pointsAhead !== null ? formatAirdropPoints(entry.pointsAhead) : "—"}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Progress toward the next rank"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(gapProgress)}
                className="mt-2 h-1.5 overflow-hidden rounded-full bg-wolf-border/40"
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-wolf-pink to-wolf-gold transition-[width] duration-700"
                  style={{ width: `${gapProgress}%` }}
                />
              </div>
            </>
          )}
        </div>

        {ranked ? (
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyRank()}
              className="wolf-focus-ring inline-flex items-center gap-1.5 rounded-xl border border-wolf-border/40 bg-wolf-surface/60 px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-wolf-pink/50 hover:text-wolf-pink"
            >
              {copied ? (
                <Check aria-hidden="true" className="size-3.5 text-wolf-green" />
              ) : (
                <Copy aria-hidden="true" className="size-3.5" />
              )}
              {copied ? "Copied" : "Copy rank"}
            </button>
            <a
              href={shareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="wolf-focus-ring inline-flex items-center gap-1.5 rounded-xl border border-wolf-border/40 bg-wolf-surface/60 px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-wolf-cyan/50 hover:text-wolf-cyan"
            >
              Share
              <ExternalLink aria-hidden="true" className="size-3" />
            </a>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-black tabular-nums text-foreground sm:text-2xl">{value}</p>
    </div>
  );
}
