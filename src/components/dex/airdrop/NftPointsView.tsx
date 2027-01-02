import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  CalendarClock,
  Crown,
  Gem,
  Layers,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Trophy,
  Users,
  WifiOff,
} from "lucide-react";
import { useDexContext } from "@/context/DexContext";
import { useNftPoints } from "@/hooks/useNftPoints";
import { useOgPassportStatus } from "@/hooks/useOgPassportStatus";
import { formatAirdropPoints } from "@/lib/airdrop";
import { NFT_PASSPORT_IMAGE, NFT_POINTS_PER_DAY } from "@/lib/nftPoints";
import type {
  NftPointsEntry,
  NftPointsLockedReason,
  NftPointsResult,
  NftPointsStats,
} from "@/lib/nftPoints";
import { openWalletModal } from "@/lib/openWallet";
import { cn } from "@/lib/utils";
import { WolfSkeleton } from "../ui/WolfSkeleton";
import { NftPointsDailyChart } from "./NftPointsDailyChart";
import { WalletAvatar, shortAddress } from "./WalletAvatar";

type NftBoard = Extract<NftPointsResult, { status: "ok" }>;

const PODIUM_STYLES: Record<number, string> = {
  1: "border-wolf-gold/50 bg-wolf-gold/10 text-wolf-gold",
  2: "border-wolf-cyan/45 bg-wolf-cyan/10 text-wolf-cyan",
  3: "border-wolf-pink/45 bg-wolf-pink/10 text-wolf-pink",
};

function formatHolderSince(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

function formatUpdatedTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function plural(count: number, one: string) {
  return `${count} ${count === 1 ? one : `${one}s`}`;
}

interface NftPointsViewProps {
  live: boolean;
}

/**
 * Point NFT tab — holder-only view of the OG Passport points board.
 * Without a connected wallet, or for wallets that are not OG Passport holders,
 * the board is locked and no holder board data is requested.
 */
export function NftPointsView({ live }: NftPointsViewProps) {
  const { wallet } = useDexContext();
  const address = wallet.address ?? null;
  const ogStatus = useOgPassportStatus(address, Boolean(address));
  const checkingPassport = Boolean(address) && ogStatus.loading;
  const isHolder = Boolean(address) && ogStatus.isHolder;
  const points = useNftPoints(address, isHolder && !ogStatus.loading);

  return (
    <div>
      <section aria-labelledby="point-nft-heading">
        <div className="max-w-2xl">
          <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-wolf-gold">
            <Gem aria-hidden="true" className="size-3.5" />
            Point NFT
          </p>
          <h2
            id="point-nft-heading"
            className="wolf-gradient-text mt-2 text-2xl font-black tracking-tight text-balance sm:text-3xl"
          >
            Hold the passport. Earn every day.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Every OG Passport NFT in your wallet is a Point NFT — it earns{" "}
            <span className="font-semibold text-foreground">
              {NFT_POINTS_PER_DAY} points per UTC day
            </span>{" "}
            for as long as you hold it, with nothing to claim. The longer a wallet has been in the
            holder registry, the higher it climbs on the holder-only board.
          </p>
        </div>
        <ul className="mt-4 flex flex-wrap gap-2 text-xs text-muted-foreground">
          <li className="inline-flex items-center gap-1.5 rounded-full border border-wolf-border/50 bg-wolf-surface/50 px-3 py-1.5">
            <Sparkles aria-hidden="true" className="size-3.5 text-wolf-gold" />1 NFT ={" "}
            {NFT_POINTS_PER_DAY} pts / day
          </li>
          <li className="inline-flex items-center gap-1.5 rounded-full border border-wolf-border/50 bg-wolf-surface/50 px-3 py-1.5">
            <CalendarClock aria-hidden="true" className="size-3.5 text-wolf-cyan" />
            Accrues every UTC day
          </li>
          <li className="inline-flex items-center gap-1.5 rounded-full border border-wolf-border/50 bg-wolf-surface/50 px-3 py-1.5">
            <ShieldCheck aria-hidden="true" className="size-3.5 text-wolf-green" />
            Board visible to holders only
          </li>
        </ul>
      </section>

      {!address ? (
        <NftPointsGate reason="wallet" holderCount={ogStatus.holderCount} />
      ) : checkingPassport ? (
        <BoardSkeleton label="Checking your OG Passport status" />
      ) : ogStatus.unavailable ? (
        <BoardUnavailable
          refreshing={ogStatus.refreshing}
          onRetry={() => void ogStatus.refresh()}
        />
      ) : !isHolder ? (
        <NftPointsGate reason="not-holder" holderCount={ogStatus.holderCount} />
      ) : points.board ? (
        <HolderBoard
          board={points.board}
          live={live}
          refreshing={points.refreshing}
          onRefresh={() => void points.refresh()}
        />
      ) : points.result?.status === "unavailable" ? (
        <BoardUnavailable refreshing={points.refreshing} onRetry={() => void points.refresh()} />
      ) : points.result?.status === "locked" ? (
        <NftPointsGate reason="not-holder" holderCount={ogStatus.holderCount} />
      ) : (
        <BoardSkeleton label="Loading your Point NFT position" />
      )}
    </div>
  );
}

interface HolderBoardProps {
  board: NftBoard;
  live: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}

function HolderBoard({ board, live, refreshing, onRefresh }: HolderBoardProps) {
  const updatedLabel = formatUpdatedTime(board.updatedAt);

  return (
    <div className="mt-8 space-y-5">
      <PositionCard
        me={board.me}
        participants={board.participants}
        live={live}
        updatedLabel={updatedLabel}
        refreshing={refreshing}
        onRefresh={onRefresh}
      />
      <StatsStrip stats={board.stats} />
      <NftPointsDailyChart me={board.me} today={board.today} />
      <BoardList
        entries={board.entries}
        me={board.me}
        participants={board.participants}
        today={board.today}
      />
      <p className="text-xs leading-relaxed text-muted-foreground">
        Points come straight from the holder registry: passports held × {NFT_POINTS_PER_DAY} × UTC
        days since the wallet was registered, counting the registration day. The board recomputes on
        every read, so there is no claim step and no daily reset.
      </p>
    </div>
  );
}

interface PositionCardProps {
  me: NftPointsEntry;
  participants: number;
  live: boolean;
  updatedLabel: string;
  refreshing: boolean;
  onRefresh: () => void;
}

function PositionCard({
  me,
  participants,
  live,
  updatedLabel,
  refreshing,
  onRefresh,
}: PositionCardProps) {
  const above = me.rank > 1 ? me.rank - 1 : null;
  const gap = me.pointsAhead === null ? null : Math.max(0, me.pointsAhead - me.totalPoints);
  const pointsToPass = gap === null ? null : gap + 1;
  const daysToPass =
    pointsToPass !== null && me.pointsPerDay > 0 ? Math.ceil(pointsToPass / me.pointsPerDay) : null;
  const chasePct =
    me.pointsAhead !== null && me.pointsAhead > 0
      ? Math.min(100, (me.totalPoints / (me.pointsAhead + 1)) * 100)
      : 100;
  const isLeader = above === null || gap === null;

  return (
    <article className="wolf-glass wolf-gradient-border relative overflow-hidden rounded-3xl p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          Your Point NFT position
        </h3>
        <div className="flex items-center gap-2">
          {live ? <LiveBadge /> : null}
          <button
            type="button"
            onClick={onRefresh}
            className="wolf-focus-ring inline-flex items-center gap-1.5 rounded-full border border-wolf-border/50 bg-wolf-surface/60 px-2.5 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:border-wolf-gold/50 hover:text-wolf-gold"
          >
            <RefreshCw aria-hidden="true" className={cn("size-3", refreshing && "animate-spin")} />
            {updatedLabel ? `Updated ${updatedLabel}` : "Refresh"}
          </button>
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
          <div>
            <p className="text-[11px] uppercase tracking-[0.16em] text-wolf-gold">Rank</p>
            <p className="mt-1 flex items-baseline gap-1.5">
              <span className="wolf-gradient-text-animated text-5xl font-black leading-none tracking-tight sm:text-6xl">
                #{me.rank}
              </span>
              <span className="text-sm font-semibold text-muted-foreground">of {participants}</span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            <WalletAvatar wallet={me.wallet} className="size-11 text-sm" />
            <div>
              <p className="font-mono text-sm font-semibold text-foreground" title={me.wallet}>
                {shortAddress(me.wallet)}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Holder since {formatHolderSince(me.holderSince)}
              </p>
            </div>
          </div>
        </div>

        <div className="lg:text-right">
          <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
            Total points
          </p>
          <p className="mt-1 flex items-baseline gap-2 lg:justify-end">
            <span className="text-4xl font-black leading-none tabular-nums text-wolf-gold sm:text-5xl">
              {formatAirdropPoints(me.totalPoints)}
            </span>
            <span className="text-sm font-semibold text-wolf-green">
              +{formatAirdropPoints(me.pointsPerDay)}/day
            </span>
          </p>
        </div>
      </div>

      <ul className="mt-5 flex flex-wrap gap-2 text-xs">
        <li className="inline-flex items-center gap-1.5 rounded-full border border-wolf-border/40 bg-wolf-surface/50 px-3 py-1.5 text-foreground">
          <Gem aria-hidden="true" className="size-3.5 text-wolf-gold" />
          {plural(me.nfts, "OG Passport")}
        </li>
        <li className="inline-flex items-center gap-1.5 rounded-full border border-wolf-border/40 bg-wolf-surface/50 px-3 py-1.5 text-foreground">
          <CalendarClock aria-hidden="true" className="size-3.5 text-wolf-cyan" />
          {plural(me.daysHeld, "day")} held
        </li>
      </ul>

      <div className="mt-6 rounded-2xl border border-wolf-border/40 bg-wolf-dark/50 p-4">
        {isLeader || gap === null ? (
          <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Crown aria-hidden="true" className="size-4 shrink-0 text-wolf-gold" />
            You hold the top spot on the Point NFT board. Keep your passports to stay ahead.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-foreground">
                {gap === 0
                  ? `Level on points with #${above}`
                  : `${formatAirdropPoints(gap)} ${gap === 1 ? "point" : "points"} behind #${above}`}
              </p>
              <p className="text-xs text-muted-foreground">
                {gap === 0
                  ? "One more point — or the passport tiebreak — flips the order."
                  : daysToPass !== null
                    ? `+${formatAirdropPoints(me.pointsPerDay)}/day closes the gap in about ${plural(daysToPass, "day")}.`
                    : null}
              </p>
            </div>
            <div
              role="progressbar"
              aria-label={`Progress toward overtaking rank ${above}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(chasePct)}
              className="mt-3 h-2 overflow-hidden rounded-full bg-wolf-border/40"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-wolf-pink via-wolf-purple to-wolf-gold transition-[width] duration-700"
                style={{ width: `${chasePct}%` }}
              />
            </div>
          </>
        )}
      </div>
    </article>
  );
}

function StatsStrip({ stats }: { stats: NftPointsStats }) {
  const tiles = [
    {
      label: "Holders",
      value: formatAirdropPoints(stats.holders),
      icon: Users,
      tint: "text-wolf-cyan",
    },
    {
      label: "Passports held",
      value: formatAirdropPoints(stats.totalNfts),
      icon: Layers,
      tint: "text-wolf-purple",
    },
    {
      label: "Earned daily",
      value: formatAirdropPoints(stats.pointsPerDay),
      unit: "pts / day",
      icon: TrendingUp,
      tint: "text-wolf-green",
    },
    {
      label: "Lifetime points",
      value: formatAirdropPoints(stats.totalPoints),
      icon: Sparkles,
      tint: "text-wolf-gold",
    },
  ];

  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {tiles.map(({ label, value, unit, icon: Icon, tint }) => (
        <div
          key={label}
          className="rounded-2xl border border-wolf-border/40 bg-wolf-surface/50 p-4"
        >
          <dt className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            <Icon aria-hidden="true" className={cn("size-3.5 shrink-0", tint)} />
            {label}
          </dt>
          <dd className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-black tabular-nums text-foreground">{value}</span>
            {unit ? (
              <span className="text-[11px] font-semibold text-muted-foreground">{unit}</span>
            ) : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

interface BoardListProps {
  entries: NftPointsEntry[];
  me: NftPointsEntry;
  participants: number;
  today: string;
}

function BoardList({ entries, me, participants, today }: BoardListProps) {
  const meInList = useMemo(
    () => entries.some((entry) => entry.wallet === me.wallet),
    [entries, me],
  );
  const hiddenCount = Math.max(0, participants - entries.length);

  return (
    <section aria-labelledby="point-nft-board-heading" className="pt-2">
      <div className="mb-4">
        <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-wolf-gold">
          <Trophy aria-hidden="true" className="size-3.5" />
          Point NFT board
        </p>
        <h3
          id="point-nft-board-heading"
          className="mt-2 text-xl font-black tracking-tight sm:text-2xl"
        >
          Longest-held passports <span className="wolf-gradient-text-animated">lead the pack</span>
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Ranked by total points (passports × {NFT_POINTS_PER_DAY} × UTC days held), then passports
          held, then earliest holder.
        </p>
      </div>

      <ol className="space-y-2" aria-describedby="point-nft-board-note">
        {entries.map((entry) => (
          <HolderRow key={entry.wallet} entry={entry} isMe={entry.wallet === me.wallet} />
        ))}
        {!meInList ? (
          <>
            <li aria-hidden="true" className="px-2 text-xs text-muted-foreground">
              …
            </li>
            <HolderRow entry={me} isMe />
          </>
        ) : null}
      </ol>

      <p id="point-nft-board-note" className="mt-4 text-xs text-muted-foreground">
        {hiddenCount > 0 ? `Showing the top ${entries.length} of ${participants} holders. ` : null}
        Days are counted through {today} (UTC) and the board recomputes on every read.
      </p>
    </section>
  );
}

function HolderRow({ entry, isMe }: { entry: NftPointsEntry; isMe: boolean }) {
  const podium = PODIUM_STYLES[entry.rank];

  return (
    <li
      className={cn(
        "flex items-center gap-3 rounded-2xl border px-3 py-3 transition-colors sm:gap-4 sm:px-4",
        podium ?? "border-wolf-border/40 bg-wolf-surface/40",
        isMe && "border-wolf-gold/60 bg-wolf-gold/10 ring-1 ring-wolf-gold/25",
      )}
    >
      <span
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-xl border text-sm font-black tabular-nums",
          podium ?? "border-wolf-border/50 bg-wolf-surface/60 text-muted-foreground",
        )}
      >
        {entry.rank}
      </span>
      <WalletAvatar wallet={entry.wallet} className="hidden size-9 text-xs sm:flex" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span
            className="truncate font-mono text-xs font-semibold text-foreground sm:text-sm"
            title={entry.wallet}
          >
            {shortAddress(entry.wallet)}
          </span>
          {entry.rank === 1 ? (
            <>
              <Crown aria-hidden="true" className="size-3.5 shrink-0 text-wolf-gold" />
              <span className="sr-only">Rank 1</span>
            </>
          ) : null}
          {isMe ? (
            <span className="rounded-md border border-wolf-gold/50 bg-wolf-gold/15 px-1.5 py-px text-[10px] font-bold uppercase tracking-[0.08em] text-wolf-gold">
              You
            </span>
          ) : null}
        </div>
        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
          {plural(entry.nfts, "passport")} · {entry.daysHeld}d held
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-sm font-black tabular-nums text-foreground sm:text-base">
          {formatAirdropPoints(entry.totalPoints)}
          <span className="ml-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            pts
          </span>
        </p>
        <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums text-wolf-green">
          <TrendingUp aria-hidden="true" className="size-3" />+
          {formatAirdropPoints(entry.pointsPerDay)}/day
        </p>
      </div>
    </li>
  );
}

interface NftPointsGateProps {
  reason: NftPointsLockedReason;
  holderCount: number;
}

function NftPointsGate({ reason, holderCount }: NftPointsGateProps) {
  const needsWallet = reason === "wallet";

  return (
    <section
      aria-label="Point NFT board is locked"
      className="wolf-card relative mt-8 overflow-hidden rounded-3xl p-6 sm:p-8"
    >
      <div className="flex flex-col items-center gap-6 text-center sm:flex-row sm:items-center sm:gap-8 sm:text-left">
        <div className="relative shrink-0">
          <img
            src={NFT_PASSPORT_IMAGE}
            alt="WolfDex OG Passport collectible artwork"
            className="h-36 w-auto rounded-2xl border border-wolf-border/60 object-cover opacity-50 grayscale sm:h-44"
            loading="lazy"
          />
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex size-12 items-center justify-center rounded-full border border-wolf-gold/50 bg-wolf-dark/85 text-wolf-gold shadow-lg backdrop-blur-sm">
              <Lock aria-hidden="true" className="size-5" />
            </span>
          </span>
        </div>

        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-wolf-gold/40 bg-wolf-gold/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-wolf-gold">
            <Lock aria-hidden="true" className="size-3" />
            Holders only
          </p>
          <h3 className="mt-4 text-xl font-black text-balance sm:text-2xl">
            {needsWallet
              ? "Connect your holder wallet to open the Point NFT board."
              : "The Point NFT board is reserved for OG Passport holders."}
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {needsWallet
              ? "Rank, daily accrual, and the distance to the holder above you are shown only to wallets holding the OG Passport."
              : `This wallet doesn't hold an OG Passport yet${
                  holderCount > 0
                    ? ` — ${plural(holderCount, "holder")} already earning ${NFT_POINTS_PER_DAY} points per passport every day`
                    : ""
                }. Get the passport to unlock the board and start compounding.`}
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
            {needsWallet ? (
              <>
                <button
                  type="button"
                  onClick={openWalletModal}
                  className="wolf-btn-gold wolf-focus-ring inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-bold"
                >
                  Connect wallet
                </button>
                <Link
                  to="/nft"
                  className="wolf-focus-ring inline-flex items-center gap-1.5 rounded-xl border border-wolf-border/50 bg-wolf-surface/60 px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-wolf-gold/50 hover:text-wolf-gold"
                >
                  Get the OG Passport
                  <ArrowUpRight aria-hidden="true" className="size-4" />
                </Link>
              </>
            ) : (
              <>
                <Link
                  to="/nft"
                  className="wolf-btn-gold wolf-focus-ring inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-bold"
                >
                  Get the OG Passport
                  <ArrowUpRight aria-hidden="true" className="size-4" />
                </Link>
                <button
                  type="button"
                  onClick={openWalletModal}
                  className="wolf-focus-ring inline-flex items-center gap-1.5 rounded-xl border border-wolf-border/50 bg-wolf-surface/60 px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-wolf-gold/50 hover:text-wolf-gold"
                >
                  Switch wallet
                </button>
              </>
            )}
          </div>

          <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
            Already holding? Open the{" "}
            <Link
              to="/nft"
              className="wolf-focus-ring font-semibold text-wolf-gold underline-offset-2 hover:underline"
            >
              OG Passport page
            </Link>{" "}
            once to verify ownership on Base — this board unlocks automatically.
          </p>
        </div>
      </div>
    </section>
  );
}

function BoardUnavailable({ refreshing, onRetry }: { refreshing: boolean; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="wolf-card mt-8 flex flex-wrap items-center justify-between gap-4 rounded-3xl p-6"
    >
      <div className="flex items-start gap-3">
        <WifiOff aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-wolf-gold" />
        <div>
          <p className="font-semibold text-foreground">The Point NFT board is offline right now.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Your passports are safe. Rank and accrual return as soon as the service is back.
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="wolf-focus-ring inline-flex items-center gap-1.5 rounded-lg border border-wolf-gold/40 bg-wolf-surface/60 px-3 py-1.5 text-xs font-semibold text-wolf-gold transition-colors hover:bg-wolf-gold/20"
      >
        <RefreshCw aria-hidden="true" className={cn("size-3", refreshing && "animate-spin")} />
        Retry
      </button>
    </div>
  );
}

function BoardSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite" className="mt-8 space-y-3">
      <span className="sr-only">{label}</span>
      <WolfSkeleton flat className="h-60 w-full rounded-3xl" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((tile) => (
          <WolfSkeleton key={tile} flat className="h-24 w-full rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

function LiveBadge() {
  return (
    <span
      title="Board updates in real time"
      className="inline-flex items-center gap-2 rounded-full border border-wolf-green/40 bg-wolf-green/10 px-3 py-1 text-[11px] font-semibold text-wolf-green"
    >
      <span className="relative flex size-2" aria-hidden="true">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-wolf-green opacity-60" />
        <span className="relative inline-flex size-2 rounded-full bg-wolf-green" />
      </span>
      Live
    </span>
  );
}
