import { useMemo, useState } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartColumn } from "lucide-react";
import { formatAirdropPoints } from "@/lib/airdrop";
import {
  NFT_POINTS_PER_DAY,
  buildNftPointsDailySeries,
  type NftPointsDailyPoint,
  type NftPointsEntry,
} from "@/lib/nftPoints";
import { cn } from "@/lib/utils";

const RANGES = [
  { value: 7, label: "7D" },
  { value: 30, label: "30D" },
  { value: 90, label: "90D" },
  { value: 0, label: "All" },
] as const;

type RangeValue = (typeof RANGES)[number]["value"];

const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 11 } as const;

function parseUtcDay(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

function formatAxisDay(date: string): string {
  return parseUtcDay(date).toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

function formatTooltipDay(date: string): string {
  return parseUtcDay(date).toLocaleDateString("en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Leaves headroom above the cumulative line on rounded tick values. */
function ceilTotalAxis(dataMax: number): number {
  const headroom = dataMax * 1.08;
  if (!Number.isFinite(headroom) || headroom <= 0) return 1;
  if (headroom >= 100) return Math.ceil(headroom / 10) * 10;
  return Math.max(1, Math.ceil(headroom));
}

function plural(count: number, one: string): string {
  return `${count} ${count === 1 ? one : `${one}s`}`;
}

interface DailyTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: NftPointsDailyPoint }>;
}

function DailyTooltip({ active, payload }: DailyTooltipProps) {
  const point = active ? payload?.[0]?.payload : undefined;
  if (!point) return null;

  return (
    <div className="rounded-xl border border-wolf-border/60 bg-wolf-dark/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
      <p className="font-semibold text-foreground">{formatTooltipDay(point.date)}</p>
      <dl className="mt-1.5 space-y-1">
        <div className="flex items-center justify-between gap-5">
          <dt className="flex items-center gap-1.5 text-muted-foreground">
            <span aria-hidden="true" className="size-2 rounded-sm bg-wolf-cyan/80" />
            Daily
          </dt>
          <dd className="font-semibold tabular-nums text-foreground">
            +{formatAirdropPoints(point.dailyPoints)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-5">
          <dt className="flex items-center gap-1.5 text-muted-foreground">
            <span aria-hidden="true" className="size-2 rounded-full bg-wolf-gold" />
            Cumulative
          </dt>
          <dd className="font-semibold tabular-nums text-wolf-gold">
            {formatAirdropPoints(point.cumulativePoints)}
          </dd>
        </div>
      </dl>
    </div>
  );
}

interface NftPointsDailyChartProps {
  me: NftPointsEntry;
  today: string;
}

/**
 * Daily Point NFT accrual for the connected holder. Every UTC day since
 * registration earns pointsPerDay, so the bars stay flat while the cumulative
 * line climbs — both come straight from the same formula as the leaderboard.
 */
export function NftPointsDailyChart({ me, today }: NftPointsDailyChartProps) {
  const [range, setRange] = useState<RangeValue>(30);

  const fullSeries = useMemo(
    () =>
      buildNftPointsDailySeries({
        holderSince: me.holderSince,
        today,
        pointsPerDay: me.pointsPerDay,
      }),
    [me.holderSince, me.pointsPerDay, today],
  );

  const series = useMemo(() => {
    if (range === 0 || fullSeries.length <= range) return fullSeries;
    return fullSeries.slice(fullSeries.length - range);
  }, [fullSeries, range]);

  const earnedInView =
    Math.round(series.reduce((sum, point) => sum + point.dailyPoints, 0) * 100) / 100;
  const latest = series[series.length - 1];
  const chartDescription =
    series.length > 0 && latest
      ? `Daily Point NFT accrual: ${plural(series.length, "UTC day")} shown, ${formatAirdropPoints(me.pointsPerDay)} points earned every day, ${formatAirdropPoints(latest.cumulativePoints)} cumulative points through ${today}.`
      : "Daily Point NFT accrual chart with no days to show yet.";

  return (
    <section
      aria-labelledby="point-nft-daily-heading"
      className="wolf-glass wolf-gradient-border rounded-3xl p-5 sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-lg">
          <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-wolf-gold">
            <ChartColumn aria-hidden="true" className="size-3.5" />
            Daily chart
          </p>
          <h3
            id="point-nft-daily-heading"
            className="mt-2 text-lg font-black tracking-tight text-balance sm:text-xl"
          >
            <span className="text-wolf-cyan">+{formatAirdropPoints(me.pointsPerDay)}</span> points
            every UTC day
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {plural(me.nfts, "passport")} × {NFT_POINTS_PER_DAY} points, banked each day at 00:00
            UTC. Bars are that day&apos;s points; the line is your running Point NFT total.
          </p>
        </div>

        <div
          role="group"
          aria-label="Chart range"
          className="inline-flex shrink-0 rounded-xl border border-wolf-border/50 bg-wolf-dark/60 p-1"
        >
          {RANGES.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              onClick={() => setRange(value)}
              aria-pressed={range === value}
              className={cn(
                "wolf-focus-ring rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors",
                range === value
                  ? "bg-wolf-gold/15 text-wolf-gold"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {series.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-wolf-border/40 bg-wolf-dark/50 p-4 text-sm text-muted-foreground">
          Your accrual history starts on your first UTC day as a holder.
        </p>
      ) : (
        <>
          <div className="mt-5 h-60 sm:h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={series}
                margin={{ top: 8, right: 0, bottom: 0, left: 0 }}
                accessibilityLayer
              >
                <defs>
                  <linearGradient id="nftPointsCumulative" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--wolf-gold)" stopOpacity={0.32} />
                    <stop offset="100%" stopColor="var(--wolf-gold)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  vertical={false}
                  stroke="var(--wolf-border)"
                  strokeOpacity={0.35}
                  strokeDasharray="3 3"
                />
                <XAxis
                  dataKey="date"
                  tickLine={false}
                  axisLine={false}
                  tick={AXIS_TICK}
                  tickMargin={8}
                  minTickGap={28}
                  tickFormatter={formatAxisDay}
                />
                <YAxis
                  yAxisId="daily"
                  width={34}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: "var(--wolf-cyan)", fontSize: 11 }}
                  allowDecimals={false}
                  domain={[0, (dataMax: number) => Math.max(2, Math.ceil(dataMax * 2))]}
                />
                <YAxis
                  yAxisId="total"
                  orientation="right"
                  width={44}
                  tickLine={false}
                  axisLine={false}
                  tick={AXIS_TICK}
                  allowDecimals={false}
                  tickCount={4}
                  domain={[0, (dataMax: number) => ceilTotalAxis(dataMax)]}
                />
                <Tooltip
                  content={<DailyTooltip />}
                  cursor={{
                    fill: "var(--wolf-surface)",
                    fillOpacity: 0.4,
                    stroke: "var(--wolf-border)",
                    strokeOpacity: 0.5,
                  }}
                />
                <Bar
                  yAxisId="daily"
                  dataKey="dailyPoints"
                  name="Daily points"
                  fill="var(--wolf-cyan)"
                  fillOpacity={0.55}
                  activeBar={{ fill: "var(--wolf-cyan)", fillOpacity: 0.9 }}
                  radius={[3, 3, 0, 0]}
                  maxBarSize={22}
                  isAnimationActive={false}
                />
                <Area
                  yAxisId="total"
                  type="monotone"
                  dataKey="cumulativePoints"
                  name="Cumulative points"
                  stroke="var(--wolf-gold)"
                  strokeWidth={2}
                  fill="url(#nftPointsCumulative)"
                  dot={
                    series.length === 1 ? { r: 4, fill: "var(--wolf-gold)", strokeWidth: 0 } : false
                  }
                  activeDot={{ r: 4, fill: "var(--wolf-gold)", strokeWidth: 0 }}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <p className="sr-only">{chartDescription}</p>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <p className="inline-flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="size-2 rounded-sm bg-wolf-cyan/60" />
                Daily points
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="size-2 rounded-full bg-wolf-gold" />
                Cumulative
              </span>
            </p>
            <p className="tabular-nums">
              {plural(series.length, "day")} in view ·{" "}
              <span className="font-semibold text-foreground">
                +{formatAirdropPoints(earnedInView)} pts
              </span>
            </p>
          </div>
        </>
      )}
    </section>
  );
}
