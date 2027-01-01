import { useNativeUsdPrice } from "@/hooks/useLtcUsdPrice";
import {
  changeClass,
  changePercentSince,
  formatChange,
  nowSeconds,
  tradesSince,
  volumeWei,
} from "@/lib/launchpad/activity";
import {
  ACTIVITY_WINDOW_SECONDS,
  type CurveActivity,
  type CurveDetail,
} from "@/lib/launchpad/chain";
import { fmtEth, fmtUsd, fmtUsdCompact, weiToUsd } from "@/lib/launchpad/format";

const DAY_SECONDS = 86_400;

interface Tile {
  label: string;
  value: string;
  className?: string;
  hint?: string;
  primary?: boolean;
}

export default function CurveStatsRow({
  detail,
  activity,
  holderCount,
}: {
  detail: CurveDetail;
  activity: CurveActivity | undefined;
  holderCount?: number;
}) {
  const usdPerNative = useNativeUsdPrice();
  const since = nowSeconds() - DAY_SECONDS;
  const hasFullDay =
    Boolean(activity) &&
    (activity!.fullHistory || (!activity!.partial && activity!.windowSeconds >= DAY_SECONDS));
  const change24h = hasFullDay
    ? changePercentSince(activity!.trades, detail.priceWei, since)
    : null;
  const volume24h = hasFullDay ? volumeWei(tradesSince(activity!.trades, since)) : null;
  const tiles: Tile[] = [
    {
      label: "Market cap",
      value: fmtUsdCompact(weiToUsd(detail.virtualMarketCapWei, usdPerNative)),
      hint: fmtEth(detail.virtualMarketCapWei, 2),
      primary: true,
    },
    {
      label: "Price",
      value: fmtUsd(weiToUsd(detail.priceWei, usdPerNative)),
      hint: fmtEth(detail.priceWei, 8),
    },
    { label: "24h change", value: formatChange(change24h), className: changeClass(change24h) },
    {
      label: "Volume 24h",
      value: hasFullDay ? fmtUsdCompact(weiToUsd(volume24h, usdPerNative)) : "—",
      hint: hasFullDay ? fmtEth(volume24h, 4) : undefined,
    },
    {
      label: "Liquidity",
      value: fmtUsdCompact(weiToUsd(detail.realEthReserves, usdPerNative)),
      hint: fmtEth(detail.realEthReserves, 4),
    },
    {
      label: "Known holders",
      value: holderCount === undefined ? "—" : String(holderCount),
      hint: holderCount === undefined ? "Holder snapshot loading" : "Top holders snapshot",
    },
  ];

  return (
    <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
      {tiles.map((tile) => (
        <div
          key={tile.label}
          className={`rounded-xl bg-wolf-surface/60 border px-3 py-2.5 min-w-0 ${
            tile.primary ? "border-wolf-red/40" : "border-wolf-border/30"
          }`}
        >
          <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">
            {tile.label}
          </dt>
          <dd
            className={`font-bold mt-0.5 truncate font-mono ${tile.primary ? "text-lg" : "text-sm"} ${tile.className ?? ""}`}
          >
            {tile.value}
          </dd>
          {tile.hint && <p className="text-[11px] text-muted-foreground truncate">{tile.hint}</p>}
        </div>
      ))}
    </dl>
  );
}
