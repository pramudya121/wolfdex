import { CheckCircle2, ExternalLink, History } from "lucide-react";
import {
  AIRDROP_DAILY_POINTS,
  AIRDROP_TASKS,
  explorerTxUrl,
  formatAirdropPoints,
  type AirdropTaskKey,
} from "@/lib/airdrop";
import type { AirdropClaimProof, AirdropDaySummary } from "@/lib/airdrop.functions";
import { shortAddress } from "./WalletAvatar";

interface AirdropActivityProps {
  today: string;
  recentDays: AirdropDaySummary[];
  recentClaims: AirdropClaimProof[];
  dailyMaxPoints?: number;
}

const TASK_LABELS: Record<AirdropTaskKey, string> = Object.fromEntries(
  AIRDROP_TASKS.map((task) => [task.key, task.label]),
) as Record<AirdropTaskKey, string>;

function shortDayLabel(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return day.slice(5);
  return date.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
}

function dayNumber(day: string): string {
  return day.slice(8, 10);
}

function formatClaimTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });
}

export function AirdropActivity({
  today,
  recentDays,
  recentClaims,
  dailyMaxPoints = AIRDROP_DAILY_POINTS,
}: AirdropActivityProps) {
  const last7Days = recentDays.slice(-7);
  if (last7Days.length === 0) return null;

  return (
    <section aria-labelledby="activity-heading" className="mt-10 grid gap-4 lg:grid-cols-5">
      <div className="wolf-card rounded-3xl p-5 sm:p-6 lg:col-span-2">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="activity-heading"
            className="text-sm font-bold uppercase tracking-[0.16em] text-muted-foreground"
          >
            Last 7 days (UTC)
          </h2>
          <span className="text-xs text-muted-foreground">
            Max {formatAirdropPoints(dailyMaxPoints)} pts/day
          </span>
        </div>

        <ol className="mt-5 grid grid-cols-7 gap-2" aria-label="Last 7 UTC days activity">
          {last7Days.map((summary) => {
            const isToday = summary.day === today;
            const complete = summary.points >= dailyMaxPoints;
            const active = summary.points > 0;
            return (
              <li key={summary.day} className="flex flex-col items-center gap-1.5">
                <span className="text-[10px] font-medium uppercase text-muted-foreground">
                  {shortDayLabel(summary.day)}
                </span>
                <div
                  title={`${summary.day}: ${formatAirdropPoints(summary.points)} pts (${summary.tasksCompleted}/${AIRDROP_TASKS.length} tasks)`}
                  className={`flex aspect-square w-full max-w-11 flex-col items-center justify-center rounded-xl border text-xs font-bold tabular-nums transition-colors ${
                    complete
                      ? "border-wolf-gold/60 bg-wolf-gold/15 text-wolf-gold"
                      : active
                        ? "border-wolf-green/50 bg-wolf-green/10 text-wolf-green"
                        : "border-wolf-border/40 bg-wolf-surface/40 text-muted-foreground"
                  } ${isToday ? "ring-2 ring-wolf-pink/50" : ""}`}
                >
                  <span>{active ? formatAirdropPoints(summary.points) : "0"}</span>
                </div>
                <span className="text-[10px] tabular-nums text-muted-foreground">
                  {dayNumber(summary.day)}
                </span>
              </li>
            );
          })}
        </ol>

        <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
          Complete at least one verified task every UTC day to keep your streak active.
        </p>
      </div>

      <div className="wolf-card rounded-3xl p-5 sm:p-6 lg:col-span-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-2 text-sm font-bold uppercase tracking-[0.16em] text-muted-foreground">
            <History aria-hidden="true" className="size-3.5" />
            Verified claims
          </h3>
          <span className="text-xs text-muted-foreground">Last 14 days</span>
        </div>

        {recentClaims.length === 0 ? (
          <p className="mt-6 text-sm text-muted-foreground">
            No verified claims yet. Complete a task above and verify your on-chain transaction to
            build your proof log.
          </p>
        ) : (
          <ol className="wolf-scroll mt-4 max-h-56 divide-y divide-wolf-border/20 overflow-y-auto pr-1">
            {recentClaims.slice(0, 10).map((claim) => (
              <li
                key={`${claim.day}-${claim.taskKey}-${claim.txHash}`}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-wolf-green" />
                  <span className="font-semibold text-foreground">
                    {TASK_LABELS[claim.taskKey]}
                  </span>
                  <span className="rounded-md border border-wolf-gold/30 bg-wolf-gold/10 px-1.5 py-0.5 text-[11px] font-bold text-wolf-gold">
                    +{formatAirdropPoints(claim.points)}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="hidden tabular-nums sm:inline">
                    {formatClaimTimestamp(claim.createdAt)} UTC
                  </span>
                  <a
                    href={explorerTxUrl(claim.txHash)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="wolf-focus-ring inline-flex items-center gap-1 rounded-md font-mono text-foreground transition-colors hover:text-wolf-pink"
                  >
                    {shortAddress(claim.txHash)}
                    <ExternalLink aria-hidden="true" className="size-3" />
                  </a>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
