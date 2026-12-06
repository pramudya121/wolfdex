import {
  changeClass,
  changePercentSince,
  formatChange,
  nowSeconds,
  tradesSince,
  volumeWei,
} from '@/lib/launchpad/activity';
import { ACTIVITY_WINDOW_SECONDS, marketCapWei, type CurveActivity, type CurveDetail } from '@/lib/launchpad/chain';
import { fmtCompactEth, fmtEth } from '@/lib/launchpad/format';

const DAY_SECONDS = 86_400;

interface Tile {
  label: string;
  value: string;
  className?: string;
  hint?: string;
}

export default function CurveStatsRow({ detail, activity }: { detail: CurveDetail; activity: CurveActivity | undefined }) {
  const since = nowSeconds() - DAY_SECONDS;
  const change24h = activity ? changePercentSince(activity.trades, detail.priceWei, since) : null;
  const volume24h = activity ? volumeWei(tradesSince(activity.trades, since)) : null;
  const marketCap = marketCapWei(detail.priceWei, detail.totalSupply, detail.decimals);
  const windowDays = Math.round(ACTIVITY_WINDOW_SECONDS / DAY_SECONDS);

  const tiles: Tile[] = [
    { label: 'Price', value: fmtEth(detail.priceWei, 8) },
    { label: 'Market cap', value: fmtCompactEth(marketCap) },
    { label: '24h change', value: formatChange(change24h), className: changeClass(change24h) },
    { label: 'Volume 24h', value: volume24h ? fmtEth(volume24h, 4) : '—' },
    { label: 'Liquidity', value: fmtEth(detail.realEthReserves, 4), hint: 'Curve reserves' },
    {
      label: 'Holders',
      value: activity ? String(activity.holders.length) : '—',
      hint: `Seen in last ${windowDays}d`,
    },
  ];

  return (
    <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
      {tiles.map((tile) => (
        <div
          key={tile.label}
          className="rounded-xl bg-wolf-surface/60 border border-wolf-border/30 px-3 py-2.5 min-w-0"
        >
          <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{tile.label}</dt>
          <dd className={`font-bold text-sm mt-0.5 truncate ${tile.className ?? ''}`}>{tile.value}</dd>
          {tile.hint && <p className="text-[11px] text-muted-foreground truncate">{tile.hint}</p>}
        </div>
      ))}
    </dl>
  );
}
