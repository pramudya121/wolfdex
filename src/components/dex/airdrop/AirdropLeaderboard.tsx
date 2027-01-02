import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  CalendarDays,
  Crown,
  Flame,
  RefreshCw,
  Search,
  Trophy,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import { formatAirdropPoints } from "@/lib/airdrop";
import type { AirdropLeaderboardEntry, AirdropLeaderboardResult } from "@/lib/airdrop.functions";
import { WolfSkeleton } from "../ui/WolfSkeleton";
import { MyRankCard } from "./MyRankCard";
import { WalletAvatar, shortAddress } from "./WalletAvatar";

type Board = Extract<AirdropLeaderboardResult, { status: "ok" }>;

interface AirdropLeaderboardProps {
  wallet: string | null;
  board: Board | null;
  loading: boolean;
  refreshing: boolean;
  unavailable: boolean;
  live: boolean;
  myMultiplier: number;
  onRefresh: () => void;
}

const PODIUM = {
  1: {
    label: "Alpha",
    ring: "border-wolf-gold/60",
    text: "text-wolf-gold",
    badge: "wolf-btn-gold",
    pillar: "h-28 sm:h-36 from-wolf-gold/35 via-wolf-gold/10",
  },
  2: {
    label: "Beta",
    ring: "border-wolf-cyan/50",
    text: "text-wolf-cyan",
    badge: "bg-wolf-cyan text-wolf-dark",
    pillar: "h-20 sm:h-24 from-wolf-cyan/30 via-wolf-cyan/10",
  },
  3: {
    label: "Hunter",
    ring: "border-wolf-pink/50",
    text: "text-wolf-pink",
    badge: "bg-wolf-pink text-wolf-dark",
    pillar: "h-14 sm:h-16 from-wolf-pink/30 via-wolf-pink/10",
  },
} as const;

function formatUpdatedTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function AirdropLeaderboard({
  wallet,
  board,
  loading,
  refreshing,
  unavailable,
  live,
  myMultiplier,
  onRefresh,
}: AirdropLeaderboardProps) {
  const [query, setQuery] = useState("");
  const me = wallet?.toLowerCase() ?? null;
  const entries = useMemo(() => board?.entries ?? [], [board]);
  const podium = [entries[1], entries[0], entries[2]] as const;
  const podiumRanks = [2, 1, 3] as const;

  const trimmedQuery = query.trim().toLowerCase();
  const isFiltering = trimmedQuery.length > 0;
  const visibleRows = useMemo(() => {
    if (isFiltering) {
      return entries.filter((entry) => entry.wallet.toLowerCase().includes(trimmedQuery));
    }
    return entries.slice(3);
  }, [entries, isFiltering, trimmedQuery]);

  const updatedLabel = board?.updatedAt ? formatUpdatedTime(board.updatedAt) : "";

  return (
    <section aria-labelledby="leaderboard-heading" className="mt-14">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-wolf-gold">
            <Trophy aria-hidden="true" className="size-3.5" />
            Leaderboard
          </p>
          <h2
            id="leaderboard-heading"
            className="mt-2 text-2xl font-black tracking-tight sm:text-3xl"
          >
            Who leads <span className="wolf-gradient-text-animated">the pack</span>
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Ranked by lifetime verified points (OG Passport 1.25× boost included), then active days.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {live ? (
            <span
              title="Leaderboard updates in real time"
              className="inline-flex items-center gap-2 rounded-full border border-wolf-green/40 bg-wolf-green/10 px-3 py-1.5 text-xs font-semibold text-wolf-green"
            >
              <span className="relative flex size-2" aria-hidden="true">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-wolf-green opacity-60" />
                <span className="relative inline-flex size-2 rounded-full bg-wolf-green" />
              </span>
              Live
            </span>
          ) : null}
          {board ? (
            <span className="inline-flex items-center gap-2 rounded-full border border-wolf-border/40 bg-wolf-surface/50 px-3 py-1.5 text-xs text-muted-foreground">
              <span className="relative flex size-2" aria-hidden="true">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-wolf-green opacity-60" />
                <span className="relative inline-flex size-2 rounded-full bg-wolf-green" />
              </span>
              <Users aria-hidden="true" className="size-3.5" />
              <span className="font-semibold tabular-nums text-foreground">
                {board.participants}
              </span>
              {board.participants === 1 ? "hunter" : "hunters"}
            </span>
          ) : null}
          {updatedLabel ? (
            <span className="hidden text-[11px] text-muted-foreground sm:inline">
              Updated {updatedLabel}
            </span>
          ) : null}
          <button
            type="button"
            onClick={onRefresh}
            aria-label="Refresh leaderboard"
            className="wolf-focus-ring inline-flex size-8 items-center justify-center rounded-full border border-wolf-border/40 bg-wolf-surface/50 text-muted-foreground transition-colors hover:border-wolf-pink/50 hover:text-wolf-pink"
          >
            <RefreshCw
              aria-hidden="true"
              className={`size-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
          </button>
        </div>
      </div>

      <MyRankCard
        wallet={me}
        entry={board?.me ?? null}
        participants={board?.participants ?? 0}
        multiplier={myMultiplier}
        loading={loading}
        unavailable={unavailable}
      />

      {board?.stats ? (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <GlobalStat label="Hunters" value={board.stats.participants.toLocaleString()} />
          <GlobalStat label="OG holders" value={board.stats.holders.toLocaleString()} />
          <GlobalStat label="Claims today" value={board.stats.claimsToday.toLocaleString()} />
          <GlobalStat label="Total claims" value={board.stats.totalClaims.toLocaleString()} />
          <GlobalStat label="Total points" value={formatAirdropPoints(board.stats.totalPoints)} />
        </div>
      ) : null}

      {loading ? (
        <div className="mt-6 grid grid-cols-3 items-end gap-3">
          <WolfSkeleton className="h-52 rounded-3xl" />
          <WolfSkeleton className="h-64 rounded-3xl" />
          <WolfSkeleton className="h-44 rounded-3xl" />
        </div>
      ) : unavailable ? (
        <div className="wolf-card mt-6 flex flex-col items-center rounded-3xl p-10 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl border border-wolf-border/50 bg-wolf-surface/60 text-muted-foreground">
            <WifiOff aria-hidden="true" className="size-5" />
          </span>
          <p className="mt-4 font-semibold text-foreground">Leaderboard is offline</p>
          <p className="mt-1 max-w-sm text-sm leading-relaxed text-muted-foreground">
            Rankings could not be loaded right now. Please try again shortly.
          </p>
          <button
            type="button"
            onClick={onRefresh}
            className="wolf-btn-primary wolf-focus-ring mt-5 rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          <ol
            aria-label="Top three hunters"
            className="relative mt-8 grid grid-cols-3 items-end gap-2 sm:gap-4"
          >
            {podium.map((entry, index) => (
              <PodiumSlot
                key={podiumRanks[index]}
                rank={podiumRanks[index]}
                entry={entry}
                isMe={!!entry && entry.wallet === me}
                delay={[0.15, 0, 0.3][index]}
              />
            ))}
          </ol>

          {entries.length > 0 ? (
            <div className="wolf-card mt-6 overflow-hidden rounded-3xl">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-wolf-border/30 px-4 py-3 sm:px-6">
                <p className="text-xs font-semibold text-muted-foreground">
                  {isFiltering
                    ? `${visibleRows.length} match${visibleRows.length === 1 ? "" : "es"} in top ${entries.length}`
                    : `Ranks #4–#${entries.length}`}
                </p>
                <div className="relative w-full sm:w-64">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                  />
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Filter wallet (0x…)"
                    aria-label="Filter leaderboard by wallet address"
                    className="wolf-focus-ring w-full rounded-xl border border-wolf-border/40 bg-wolf-surface/60 py-1.5 pl-8 pr-8 font-mono text-xs text-foreground placeholder:font-sans placeholder:text-muted-foreground"
                  />
                  {query ? (
                    <button
                      type="button"
                      onClick={() => setQuery("")}
                      aria-label="Clear filter"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      <X aria-hidden="true" className="size-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>

              {visibleRows.length > 0 ? (
                <>
                  <div className="grid grid-cols-[3rem_1fr_auto] items-center gap-3 border-b border-wolf-border/30 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground sm:grid-cols-[3.5rem_1fr_5.5rem_5.5rem_5.5rem_5.5rem] sm:px-6">
                    <span>Rank</span>
                    <span>Hunter</span>
                    <span className="hidden text-right sm:block">Streak</span>
                    <span className="hidden text-right sm:block">Days</span>
                    <span className="hidden text-right sm:block">Today</span>
                    <span className="text-right">Points</span>
                  </div>
                  <ol className="wolf-scroll max-h-[28rem] overflow-y-auto">
                    {visibleRows.map((entry, index) => (
                      <LeaderboardRow
                        key={entry.wallet}
                        entry={entry}
                        isMe={entry.wallet === me}
                        index={index}
                      />
                    ))}
                  </ol>
                </>
              ) : (
                <p className="px-4 py-8 text-center text-sm text-muted-foreground sm:px-6">
                  {isFiltering
                    ? `No wallet matching "${query.trim()}" in the top ${entries.length}.`
                    : "Claim a spot beyond the podium to appear here."}
                </p>
              )}
              {board?.me && board.me.rank > entries.length ? (
                <p className="border-t border-wolf-border/30 bg-wolf-surface/40 px-4 py-2.5 text-center text-xs text-muted-foreground sm:px-6">
                  Your wallet is ranked{" "}
                  <span className="font-bold text-foreground">#{board.me.rank}</span> — shown in
                  Your Rank above.
                </p>
              ) : null}
            </div>
          ) : (
            <p className="mt-6 text-center text-sm text-muted-foreground">
              No one has claimed a task yet — the Alpha spot is yours to take.
            </p>
          )}
        </>
      )}
    </section>
  );
}

function PodiumSlot({
  rank,
  entry,
  isMe,
  delay,
}: {
  rank: 1 | 2 | 3;
  entry: AirdropLeaderboardEntry | undefined;
  isMe: boolean;
  delay: number;
}) {
  const style = PODIUM[rank];
  const isAlpha = rank === 1;

  return (
    <motion.li
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
      className="flex min-w-0 flex-col items-center"
    >
      <div
        className={`relative flex w-full flex-col items-center rounded-3xl px-2 pb-4 pt-8 text-center sm:px-4 ${
          isAlpha ? "wolf-card wolf-gradient-border wolf-gold-glow" : "wolf-card"
        } ${isMe ? "ring-2 ring-wolf-pink/60" : ""}`}
      >
        {isAlpha ? (
          <Crown
            aria-hidden="true"
            className="wolf-float absolute -top-5 size-9 fill-wolf-gold/30 text-wolf-gold drop-shadow-[0_0_12px_var(--wolf-gold)]"
          />
        ) : null}

        <div className="relative">
          {entry ? (
            <WalletAvatar
              wallet={entry.wallet}
              className={`border-2 ${style.ring} ${isAlpha ? "size-16 text-base sm:size-20 sm:text-lg" : "size-12 text-sm sm:size-16 sm:text-base"}`}
            />
          ) : (
            <span
              className={`flex items-center justify-center rounded-full border-2 border-dashed border-wolf-border/60 text-muted-foreground ${isAlpha ? "size-16 sm:size-20" : "size-12 sm:size-16"}`}
            >
              ?
            </span>
          )}
          <span
            className={`absolute -bottom-2 left-1/2 flex size-6 -translate-x-1/2 items-center justify-center rounded-full text-[11px] font-black ${style.badge}`}
          >
            {rank}
          </span>
        </div>

        <p className={`mt-4 text-[10px] font-semibold uppercase tracking-[0.2em] ${style.text}`}>
          {style.label}
        </p>
        <p className="mt-1 w-full truncate font-mono text-xs text-foreground sm:text-sm">
          {entry ? shortAddress(entry.wallet) : "Open slot"}
          {isMe ? <span className="ml-1 font-sans font-bold text-wolf-pink">(You)</span> : null}
        </p>
        <p
          className={`mt-2 font-black tabular-nums leading-none ${isAlpha ? "text-3xl sm:text-4xl" : "text-2xl sm:text-3xl"}`}
        >
          {entry ? formatAirdropPoints(entry.totalPoints) : 0}
        </p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          points
          {entry && entry.multiplier > 1 ? (
            <span
              title="OG Passport holder boost"
              className="ml-1.5 inline-flex items-center gap-0.5 rounded-md border border-wolf-gold/40 bg-wolf-gold/10 px-1 py-0.5 font-bold text-wolf-gold"
            >
              <Crown aria-hidden="true" className="size-2.5" />
              {entry.multiplier}×
            </span>
          ) : null}
        </p>
        {entry ? (
          <div className="mt-2 hidden flex-wrap items-center justify-center gap-2 text-[11px] text-muted-foreground sm:inline-flex">
            <span className="inline-flex items-center gap-1">
              <CalendarDays aria-hidden="true" className="size-3" />
              {entry.activeDays}d
            </span>
            {entry.streakDays >= 2 ? (
              <span className="inline-flex items-center gap-0.5 font-semibold text-wolf-gold">
                <Flame aria-hidden="true" className="size-3" />
                {entry.streakDays}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
      <div
        aria-hidden="true"
        className={`mt-2 w-[85%] rounded-t-2xl border-x border-t border-wolf-border/30 bg-gradient-to-b to-transparent ${style.pillar}`}
      />
    </motion.li>
  );
}

function LeaderboardRow({
  entry,
  isMe,
  index,
}: {
  entry: AirdropLeaderboardEntry;
  isMe: boolean;
  index: number;
}) {
  return (
    <motion.li
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.3, delay: Math.min(index, 12) * 0.03 }}
      aria-current={isMe ? "true" : undefined}
      className={`grid grid-cols-[3rem_1fr_auto] items-center gap-3 border-b border-wolf-border/20 px-4 py-3 last:border-b-0 sm:grid-cols-[3.5rem_1fr_5.5rem_5.5rem_5.5rem_5.5rem] sm:px-6 ${
        isMe ? "bg-wolf-pink/10" : "transition-colors hover:bg-wolf-surface-hover/60"
      }`}
    >
      <span className="font-mono text-sm font-bold tabular-nums text-muted-foreground">
        #{entry.rank}
      </span>
      <span className="flex min-w-0 items-center gap-3">
        <WalletAvatar wallet={entry.wallet} className="size-8 text-[10px]" />
        <span className="truncate font-mono text-sm text-foreground">
          {shortAddress(entry.wallet)}
        </span>
        {entry.multiplier > 1 ? (
          <span
            title="OG Passport holder boost"
            className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-wolf-gold/40 bg-wolf-gold/10 px-1.5 py-0.5 text-[10px] font-bold text-wolf-gold"
          >
            <Crown aria-hidden="true" className="size-2.5" />
            {entry.multiplier}×
          </span>
        ) : null}
        {isMe ? (
          <span className="shrink-0 rounded-md bg-wolf-pink px-1.5 py-0.5 text-[10px] font-bold text-wolf-dark">
            You
          </span>
        ) : null}
      </span>
      <span className="hidden items-center justify-end gap-1 text-right text-sm tabular-nums text-muted-foreground sm:inline-flex">
        {entry.streakDays >= 2 ? (
          <span className="inline-flex items-center gap-0.5 font-semibold text-wolf-gold">
            <Flame aria-hidden="true" className="size-3.5" />
            {entry.streakDays}d
          </span>
        ) : entry.streakDays === 1 ? (
          "1d"
        ) : (
          "—"
        )}
      </span>
      <span className="hidden text-right text-sm tabular-nums text-muted-foreground sm:block">
        {entry.activeDays}
      </span>
      <span className="hidden text-right text-sm tabular-nums text-muted-foreground sm:block">
        {entry.todayPoints > 0 ? `+${formatAirdropPoints(entry.todayPoints)}` : "—"}
      </span>
      <span className="text-right text-sm font-bold tabular-nums text-foreground">
        {formatAirdropPoints(entry.totalPoints)}
      </span>
    </motion.li>
  );
}

function GlobalStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-wolf-border/40 bg-wolf-surface/50 px-4 py-3">
      <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-black tabular-nums text-foreground sm:text-xl">{value}</p>
    </div>
  );
}
