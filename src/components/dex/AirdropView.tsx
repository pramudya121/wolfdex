import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { motion } from "framer-motion";
import {
  ArrowLeftRight,
  Check,
  Clock,
  Crown,
  Dices,
  Droplets,
  ExternalLink,
  Flame,
  Globe,
  RefreshCw,
  ScanSearch,
  Sprout,
  WifiOff,
  type LucideIcon,
} from "lucide-react";
import {
  AIRDROP_DAILY_POINTS,
  AIRDROP_TASKS,
  explorerTxUrl,
  formatAirdropPoints,
  todayUtcDate,
  type AirdropTaskKey,
} from "@/lib/airdrop";
import { OG_PASSPORT_POINT_MULTIPLIER, applyOgMultiplier } from "@/lib/ogPassport";
import { useDexContext } from "@/context/DexContext";
import { useAirdropTasks } from "@/hooks/useAirdropTasks";
import { useAirdropLeaderboard } from "@/hooks/useAirdropLeaderboard";
import { useAirdropEligibility } from "@/hooks/useAirdropEligibility";
import { useAirdropRealtime } from "@/hooks/useAirdropRealtime";
import { useOgPassportStatus } from "@/hooks/useOgPassportStatus";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { AirdropActivity } from "./airdrop/AirdropActivity";
import { AirdropLeaderboard } from "./airdrop/AirdropLeaderboard";
import { AirdropNav, type AirdropTab } from "./airdrop/AirdropNav";
import { AirdropRules } from "./airdrop/AirdropRules";
import { NftPointsView } from "./airdrop/NftPointsView";
import { openWalletModal } from "@/lib/openWallet";
import { WolfSkeleton } from "./ui/WolfSkeleton";

interface AirdropViewProps {
  activeTab: AirdropTab;
  onTabChange: (tab: AirdropTab) => void;
}

const TASK_STYLES: Record<AirdropTaskKey, { icon: LucideIcon; tile: string }> = {
  swap: { icon: ArrowLeftRight, tile: "border-wolf-pink/35 bg-wolf-pink/10 text-wolf-pink" },
  liquidity: { icon: Droplets, tile: "border-wolf-cyan/35 bg-wolf-cyan/10 text-wolf-cyan" },
  farming: { icon: Sprout, tile: "border-wolf-green/35 bg-wolf-green/10 text-wolf-green" },
  casino: { icon: Dices, tile: "border-wolf-gold/35 bg-wolf-gold/10 text-wolf-gold" },
  domains: { icon: Globe, tile: "border-wolf-purple/35 bg-wolf-purple/10 text-wolf-purple" },
};

function useUtcMidnightCountdown() {
  const [remaining, setRemaining] = useState<string | null>(null);

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const nextReset = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
      const diff = Math.max(0, nextReset - now.getTime());
      const hours = String(Math.floor(diff / 3_600_000)).padStart(2, "0");
      const minutes = String(Math.floor((diff % 3_600_000) / 60_000)).padStart(2, "0");
      const seconds = String(Math.floor((diff % 60_000) / 1000)).padStart(2, "0");
      setRemaining(`${hours}:${minutes}:${seconds}`);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  return remaining;
}

export default function AirdropView({ activeTab, onTabChange }: AirdropViewProps) {
  const { wallet } = useDexContext();
  const { claiming, completeTask } = useAirdropTasks(wallet.address, wallet.signer ?? null);
  const leaderboard = useAirdropLeaderboard(wallet.address);
  const eligibility = useAirdropEligibility(
    wallet.address,
    Boolean(wallet.address && leaderboard.board && !leaderboard.unavailable),
  );
  const ogStatus = useOgPassportStatus(wallet.address, Boolean(wallet.address));
  const countdown = useUtcMidnightCountdown();
  const { live } = useAirdropRealtime();
  const serverMe = leaderboard.board?.me ?? null;
  const boardMultiplier = leaderboard.board?.myMultiplier ?? 1;
  const myMultiplier = Math.max(boardMultiplier, ogStatus.isHolder ? ogStatus.multiplier : 1);
  const isOgHolder = myMultiplier > 1 || ogStatus.isHolder;

  // Only server-verified on-chain claims count.
  const todayClaimsByTask = useMemo(() => {
    const map = new Map<AirdropTaskKey, string>();
    for (const claim of leaderboard.board?.myTodayClaims ?? []) {
      map.set(claim.taskKey, claim.txHash);
    }
    return map;
  }, [leaderboard.board]);

  const completedToday = useMemo(
    () => new Set(leaderboard.board?.myCompletedToday ?? []),
    [leaderboard.board],
  );
  const readyCount = AIRDROP_TASKS.filter(
    (task) => !completedToday.has(task.key) && Boolean(eligibility.ready[task.key]),
  ).length;
  const todayPoints = applyOgMultiplier(
    AIRDROP_TASKS.filter((task) => completedToday.has(task.key)).reduce(
      (sum, task) => sum + task.points,
      0,
    ),
    myMultiplier,
  );
  const dailyMaxPoints = applyOgMultiplier(AIRDROP_DAILY_POINTS, myMultiplier);
  const totalPoints = leaderboard.board ? (serverMe?.totalPoints ?? 0) : undefined;
  const activeDays = leaderboard.board ? (serverMe?.activeDays ?? 0) : undefined;
  const streakDays = leaderboard.board ? (serverMe?.streakDays ?? 0) : undefined;
  const progressPct = Math.min(100, (todayPoints / dailyMaxPoints) * 100);
  const tasksLoading = Boolean(wallet.address) && leaderboard.loading;

  return (
    <div className="mx-auto max-w-5xl">
      <section className="wolf-card rounded-3xl p-6 sm:p-10">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-xl">
            <div className="flex flex-wrap items-center gap-2">
              <p className="inline-flex items-center rounded-full border border-wolf-gold/40 bg-wolf-gold/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-wolf-gold">
                Airdrop · Daily Tasks
              </p>
              {isOgHolder ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-wolf-gold/50 bg-wolf-gold/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-wolf-gold">
                  <Crown aria-hidden="true" className="size-3.5" />
                  OG Passport · {myMultiplier}× boost active
                </span>
              ) : (
                <Link
                  to="/nft"
                  className="wolf-focus-ring inline-flex items-center gap-1.5 rounded-full border border-wolf-border/50 bg-wolf-surface/60 px-3 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:border-wolf-gold/50 hover:text-wolf-gold"
                >
                  <Crown aria-hidden="true" className="size-3.5" />
                  OG Passport holders earn {OG_PASSPORT_POINT_MULTIPLIER}×
                </Link>
              )}
            </div>
            <h1 className="wolf-gradient-text mt-5 text-4xl font-black tracking-tight text-balance sm:text-5xl">
              Hunt every day. Stack points.
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-relaxed text-muted-foreground sm:text-base">
              Five on-chain tasks reset every day at 00:00 UTC. Complete them and verify your
              transaction to earn up to {formatAirdropPoints(dailyMaxPoints)} points per day toward
              the WOLFDEX airdrop
              {isOgHolder ? " — your OG Passport boost is included." : "."}
            </p>
          </div>

          <div className="grid w-full max-w-sm shrink-0 grid-cols-3 gap-3">
            <div className="col-span-3 rounded-2xl border border-wolf-border/40 bg-wolf-surface/60 p-4">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                  Today
                </span>
                <span className="text-xs text-muted-foreground">
                  {completedToday.size}/{AIRDROP_TASKS.length} tasks
                </span>
              </div>
              <div className="mt-2 flex items-end gap-2">
                <span className="text-4xl font-black leading-none text-foreground">
                  {formatAirdropPoints(todayPoints)}
                </span>
                <span className="pb-1 text-sm font-semibold text-wolf-gold">
                  / {formatAirdropPoints(dailyMaxPoints)} pts
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Daily points progress"
                aria-valuemin={0}
                aria-valuemax={dailyMaxPoints}
                aria-valuenow={todayPoints}
                className="mt-3 h-2 overflow-hidden rounded-full bg-wolf-border/40"
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-wolf-pink to-wolf-gold transition-[width] duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <div className="rounded-2xl border border-wolf-border/40 bg-wolf-surface/50 p-3.5">
              <div className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                Total
              </div>
              <div className="mt-1 text-xl font-black tabular-nums text-foreground sm:text-2xl">
                {totalPoints !== undefined ? formatAirdropPoints(totalPoints) : "—"}
              </div>
            </div>

            <div className="rounded-2xl border border-wolf-border/40 bg-wolf-surface/50 p-3.5">
              <div className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                Days
              </div>
              <div className="mt-1 text-xl font-black tabular-nums text-foreground sm:text-2xl">
                {activeDays ?? "—"}
              </div>
            </div>

            <div className="rounded-2xl border border-wolf-border/40 bg-wolf-surface/50 p-3.5">
              <div className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                Streak
              </div>
              <div className="mt-1 inline-flex items-center gap-1 text-xl font-black tabular-nums text-foreground sm:text-2xl">
                {streakDays && streakDays > 0 ? (
                  <Flame aria-hidden="true" className="size-4 text-wolf-gold" />
                ) : null}
                {streakDays !== undefined ? `${streakDays}d` : "—"}
              </div>
            </div>
          </div>
        </div>
      </section>

      <Tabs
        value={activeTab}
        onValueChange={(value) => onTabChange(value as AirdropTab)}
        className="mt-8"
      >
        <AirdropNav isOgHolder={isOgHolder} />

        <TabsContent value="quest" className="mt-8 focus-visible:outline-none">
          <section aria-labelledby="daily-tasks-heading">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 id="daily-tasks-heading" className="text-lg font-bold sm:text-xl">
                    Today&apos;s tasks
                  </h2>
                  {readyCount > 0 ? (
                    <span className="rounded-full border border-wolf-cyan/40 bg-wolf-cyan/10 px-2.5 py-0.5 text-[11px] font-bold text-wolf-cyan">
                      {readyCount} ready to claim
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  Complete the action on-chain, then verify your transaction to claim today&apos;s
                  points.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {wallet.address && !leaderboard.unavailable ? (
                  <button
                    type="button"
                    onClick={() => void eligibility.scan()}
                    disabled={eligibility.scanning}
                    className="wolf-focus-ring inline-flex items-center gap-1.5 rounded-full border border-wolf-border/40 bg-wolf-surface/50 px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-wolf-cyan/50 hover:text-wolf-cyan disabled:opacity-60"
                  >
                    <ScanSearch
                      aria-hidden="true"
                      className={`size-3.5 ${eligibility.scanning ? "animate-pulse" : ""}`}
                    />
                    {eligibility.scanning ? "Scanning…" : "Scan on-chain"}
                  </button>
                ) : null}
                <p className="inline-flex items-center gap-2 rounded-full border border-wolf-border/40 bg-wolf-surface/50 px-3 py-1.5 text-xs text-muted-foreground">
                  <Clock aria-hidden="true" className="size-3.5" />
                  <span>Resets in</span>
                  <span className="font-mono font-semibold tabular-nums text-foreground">
                    {countdown ?? "--:--:--"}
                  </span>
                </p>
              </div>
            </div>

            {leaderboard.unavailable && wallet.address ? (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-wolf-gold/30 bg-wolf-gold/10 px-4 py-3 text-xs text-foreground">
                <span className="inline-flex items-center gap-2">
                  <WifiOff aria-hidden="true" className="size-4 shrink-0 text-wolf-gold" />
                  Verification service is currently offline. Your past verified claims are safe.
                </span>
                <button
                  type="button"
                  onClick={() => void leaderboard.refresh()}
                  className="wolf-focus-ring inline-flex items-center gap-1.5 rounded-lg border border-wolf-gold/40 bg-wolf-surface/60 px-2.5 py-1 font-semibold text-wolf-gold transition-colors hover:bg-wolf-gold/20"
                >
                  <RefreshCw
                    aria-hidden="true"
                    className={`size-3 ${leaderboard.refreshing ? "animate-spin" : ""}`}
                  />
                  Retry
                </button>
              </div>
            ) : null}

            {!wallet.address ? (
              <div className="wolf-card flex flex-col items-center rounded-2xl p-8 text-center">
                <p className="text-sm text-muted-foreground">
                  Connect the wallet you want to track to see today&apos;s tasks.
                </p>
                <button
                  type="button"
                  onClick={openWalletModal}
                  className="wolf-btn-primary wolf-focus-ring mt-4 rounded-xl px-5 py-2.5 text-sm font-semibold"
                >
                  Connect wallet
                </button>
              </div>
            ) : tasksLoading ? (
              <ul className="space-y-3" aria-label="Loading today's tasks">
                {AIRDROP_TASKS.map((task) => (
                  <li key={task.key}>
                    <WolfSkeleton flat className="h-24 w-full rounded-2xl" />
                  </li>
                ))}
              </ul>
            ) : (
              <ol className="space-y-3">
                {AIRDROP_TASKS.map((task, index) => {
                  const done = completedToday.has(task.key);
                  const proofTx = todayClaimsByTask.get(task.key);
                  const readyTx = !done ? eligibility.ready[task.key] : undefined;
                  const taskPoints = applyOgMultiplier(task.points, myMultiplier);
                  const { icon: Icon, tile } = TASK_STYLES[task.key];
                  return (
                    <motion.li
                      key={task.key}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.35, delay: index * 0.05, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <div
                        className={`wolf-pool-card flex flex-col gap-4 rounded-2xl p-4 sm:flex-row sm:items-center sm:p-5 ${
                          done ? "border-wolf-green/40" : readyTx ? "border-wolf-cyan/40" : ""
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
                          <span
                            className={`flex size-11 shrink-0 items-center justify-center rounded-xl border ${tile}`}
                          >
                            <Icon aria-hidden="true" className="size-5" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-semibold text-foreground">{task.label}</h3>
                              <span
                                title={
                                  isOgHolder
                                    ? `Base +${task.points} × ${myMultiplier} OG Passport boost`
                                    : undefined
                                }
                                className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                                  done
                                    ? "border-wolf-green/40 bg-wolf-green/10 text-wolf-green"
                                    : "border-wolf-gold/40 bg-wolf-gold/10 text-wolf-gold"
                                }`}
                              >
                                +{formatAirdropPoints(taskPoints)} {taskPoints === 1 ? "pt" : "pts"}
                              </span>
                              {isOgHolder ? (
                                <span className="inline-flex items-center gap-1 rounded-md border border-wolf-gold/40 bg-wolf-gold/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-wolf-gold">
                                  <Crown aria-hidden="true" className="size-3" />
                                  {myMultiplier}×
                                </span>
                              ) : null}
                              {done && proofTx ? (
                                <a
                                  href={explorerTxUrl(proofTx)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="wolf-focus-ring inline-flex items-center gap-1 rounded-md text-[11px] font-mono text-muted-foreground transition-colors hover:text-wolf-pink"
                                >
                                  Proof
                                  <ExternalLink aria-hidden="true" className="size-3" />
                                </a>
                              ) : readyTx ? (
                                <a
                                  href={explorerTxUrl(readyTx)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="wolf-focus-ring inline-flex items-center gap-1 rounded-md border border-wolf-cyan/40 bg-wolf-cyan/10 px-2 py-0.5 text-[11px] font-bold text-wolf-cyan transition-colors hover:bg-wolf-cyan/20"
                                >
                                  Ready
                                  <ExternalLink aria-hidden="true" className="size-3" />
                                </a>
                              ) : null}
                            </div>
                            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                              {task.description}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2 pl-14 sm:justify-end sm:pl-0">
                          <Link
                            to={task.href}
                            className="wolf-focus-ring inline-flex items-center justify-center whitespace-nowrap rounded-xl border border-wolf-border/40 bg-wolf-surface/60 px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:border-wolf-pink/50 hover:text-wolf-pink"
                          >
                            {task.cta}
                          </Link>
                          {done ? (
                            <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-wolf-green/40 bg-wolf-green/10 px-3.5 py-2 text-xs font-semibold text-wolf-green">
                              <Check aria-hidden="true" className="size-3.5" />
                              Done today
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void completeTask(task.key)}
                              disabled={claiming !== null || leaderboard.unavailable}
                              aria-busy={claiming === task.key}
                              className="wolf-btn-gold wolf-focus-ring inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {claiming === task.key ? "Verifying…" : "Verify & claim"}
                            </button>
                          )}
                        </div>
                      </div>
                    </motion.li>
                  );
                })}
              </ol>
            )}

            <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
              Complete each task on-chain first, then claim. We verify a successful user transaction
              from your wallet today on the block explorer before awarding points — admin calls are
              excluded, and one transaction proves one task. Tasks reset at 00:00 UTC; claimed
              points stay in your total.{" "}
              {isOgHolder
                ? `Your ${myMultiplier}× OG Passport boost is applied to every verified task and your lifetime total.`
                : `WolfDex OG Passport holders earn a ${OG_PASSPORT_POINT_MULTIPLIER}× multiplier on every point.`}
            </p>
          </section>

          {wallet.address && leaderboard.board ? (
            <AirdropActivity
              today={leaderboard.board.today ?? todayUtcDate()}
              recentDays={leaderboard.board.myRecentDays}
              recentClaims={leaderboard.board.myRecentClaims}
              dailyMaxPoints={dailyMaxPoints}
            />
          ) : null}

          <AirdropRules holderCount={leaderboard.board?.stats.holders ?? ogStatus.holderCount} />
        </TabsContent>

        <TabsContent value="leaderboard" className="mt-8 focus-visible:outline-none">
          <AirdropLeaderboard
            wallet={wallet.address ?? null}
            board={leaderboard.board}
            loading={leaderboard.loading}
            refreshing={leaderboard.refreshing}
            unavailable={leaderboard.unavailable}
            live={live}
            myMultiplier={myMultiplier}
            onRefresh={leaderboard.refresh}
          />
        </TabsContent>

        <TabsContent value="point-nft" className="mt-8 focus-visible:outline-none">
          <NftPointsView live={live} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
