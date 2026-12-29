import { ethers } from "ethers";
import {
  CHANGE_WINDOWS,
  changeClass,
  changePercentSince,
  formatChange,
  nowSeconds,
} from "@/lib/launchpad/activity";
import type { CurveDetail, CurveTrade } from "@/lib/launchpad/chain";
import { fmtEth } from "@/lib/launchpad/format";
import { ProgressBar, Stat, TokenLogoImage } from "./ui";
import TokenSocialLinks from "./TokenSocialLinks";

interface CurveInfoCardProps {
  detail: CurveDetail;
  trades: CurveTrade[] | undefined;
  logo: string;
  socialLinks?: unknown;
}

export default function CurveInfoCard({ detail, trades, logo, socialLinks }: CurveInfoCardProps) {
  const now = nowSeconds();
  const symbol = detail.symbol ?? "TOKEN";
  const tokenReserve = detail.realTokenReserves
    ? Number(ethers.utils.formatUnits(detail.realTokenReserves, detail.decimals)).toLocaleString(
        undefined,
        { maximumFractionDigits: 2 },
      )
    : "—";
  const maxBuy = fmtEth(detail.maxBuyEth, 4);
  const progressBps = detail.progress === null ? 0 : Math.round(detail.progress * 100);
  const graduationTarget =
    detail.realEthReserves && progressBps > 0
      ? detail.realEthReserves.mul(10_000).div(progressBps)
      : null;
  const statusText = detail.graduated
    ? "Graduated to the AMM."
    : detail.graduationReady
      ? "Ready to graduate."
      : "Still on the bonding curve.";

  return (
    <section aria-labelledby="curve-info-title" className="wolf-card rounded-2xl p-4 min-w-0">
      <div className="flex items-center gap-3 min-w-0">
        <TokenLogoImage
          src={logo}
          alt=""
          className="w-10 h-10 rounded-lg object-cover bg-wolf-surface shrink-0"
        />
        <div className="min-w-0">
          <h2 id="curve-info-title" className="font-bold truncate">
            Curve details
          </h2>
          <p className="text-xs text-muted-foreground truncate">
            {detail.name ?? "Unknown token"} · <span className="font-mono">{symbol}</span>
          </p>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-2 mt-4">
        <Stat label="Tokens in curve" value={tokenReserve} hint={symbol} />
        <Stat label="Max buy / tx" value={maxBuy} hint="Launchpad limit" />
      </dl>

      <dl className="grid grid-cols-3 gap-2 mt-3">
        {CHANGE_WINDOWS.filter((window) => window.label.toLowerCase() !== "24h").map((window) => {
          const change = trades
            ? changePercentSince(trades, detail.priceWei, now - window.seconds)
            : null;
          return (
            <div key={window.label} className="rounded-lg bg-wolf-surface/60 py-2 text-center">
              <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                {window.label}
              </dt>
              <dd className={`text-xs font-semibold mt-0.5 ${changeClass(change)}`}>
                {formatChange(change)}
              </dd>
            </div>
          );
        })}
      </dl>

      <div className="mt-4">
        <ProgressBar value={detail.progress} label="Bonding progress" />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-wolf-surface/60 p-3">
        <div className="min-w-0">
          <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Raised</dt>
          <dd className="mt-1 truncate font-mono text-sm font-semibold">
            {fmtEth(detail.realEthReserves, 4)}
          </dd>
        </div>
        <div className="min-w-0 text-right">
          <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
            Graduation target
          </dt>
          <dd className="mt-1 truncate font-mono text-sm font-semibold">
            {graduationTarget ? fmtEth(graduationTarget, 4) : "—"}
          </dd>
        </div>
      </dl>
      <p className="text-xs text-muted-foreground mt-3">{statusText}</p>
      <TokenSocialLinks links={socialLinks} />
    </section>
  );
}
