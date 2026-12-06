import { CHANGE_WINDOWS, changeClass, changePercentSince, formatChange, nowSeconds } from '@/lib/launchpad/activity';
import { marketCapWei, type CurveDetail, type CurveTrade } from '@/lib/launchpad/chain';
import { fmtCompactEth, fmtEth } from '@/lib/launchpad/format';
import { ProgressBar, Stat } from './ui';

interface CurveInfoCardProps {
  detail: CurveDetail;
  trades: CurveTrade[] | undefined;
  logo: string;
}

export default function CurveInfoCard({ detail, trades, logo }: CurveInfoCardProps) {
  const now = nowSeconds();
  const symbol = detail.symbol ?? 'TOKEN';
  const marketCap = marketCapWei(detail.priceWei, detail.totalSupply, detail.decimals);
  const statusText = detail.graduated
    ? 'Graduated to the AMM.'
    : detail.graduationReady
      ? 'Ready to graduate.'
      : 'Still on the bonding curve.';

  return (
    <section aria-labelledby="curve-info-title" className="wolf-card rounded-2xl p-4 min-w-0">
      <div className="flex items-center gap-3 min-w-0">
        <img src={logo} alt="" className="w-10 h-10 rounded-lg object-cover bg-wolf-surface shrink-0" />
        <div className="min-w-0">
          <h2 id="curve-info-title" className="font-bold truncate">
            Information
          </h2>
          <p className="text-xs text-muted-foreground truncate">
            {detail.name ?? 'Unknown token'} · <span className="font-mono">{symbol}</span>
          </p>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-2 mt-4">
        <Stat label="Price" value={fmtEth(detail.priceWei, 8)} />
        <Stat label="Market cap" value={fmtCompactEth(marketCap)} />
      </dl>

      <dl className="grid grid-cols-4 gap-2 mt-3">
        {CHANGE_WINDOWS.map((window) => {
          const change = trades ? changePercentSince(trades, detail.priceWei, now - window.seconds) : null;
          return (
            <div key={window.label} className="rounded-lg bg-wolf-surface/60 py-2 text-center">
              <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">{window.label}</dt>
              <dd className={`text-xs font-semibold mt-0.5 ${changeClass(change)}`}>{formatChange(change)}</dd>
            </div>
          );
        })}
      </dl>

      <div className="mt-4">
        <ProgressBar value={detail.progress} label="Bonding progress" />
      </div>
      <p className="text-xs text-muted-foreground mt-3">{statusText}</p>
    </section>
  );
}
