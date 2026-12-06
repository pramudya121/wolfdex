import { TrendingUp } from 'lucide-react';
import { useDexContext } from '@/context/DexContext';
import { useCurveUserState } from '@/hooks/useLaunchpad';
import { isZeroAddress, type CurveDetail } from '@/lib/launchpad/chain';
import {
  explorerAddressUrl,
  fmtDate,
  fmtDuration,
  fmtEth,
  fmtPercentFromBps,
  fmtTokens,
  shortAddress,
} from '@/lib/launchpad/format';
import { Panel, ProgressBar, Stat } from './ui';

export default function CurveStatsPanel({ detail }: { detail: CurveDetail }) {
  const { wallet } = useDexContext();
  const { data: userState } = useCurveUserState(detail.curve, wallet.address);

  const migrationLabel = detail.graduated
    ? 'Graduated'
    : detail.graduationReady
      ? 'Ready'
      : detail.migrationInProgress
        ? 'In progress'
        : 'Not ready';
  const antiSnipeLabel = detail.antiSnipeActive === null ? '—' : detail.antiSnipeActive ? 'Active' : 'Inactive';
  const hasPair = !!detail.pair && !isZeroAddress(detail.pair);

  return (
    <Panel
      title="Curve state"
      description="Live reads from the bonding curve contract"
      icon={<TrendingUp className="h-5 w-5 text-wolf-pink" />}
    >
      <div className="mb-5">
        <ProgressBar value={detail.progress} label="Bonding progress" />
      </div>

      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Stat label="Price" value={fmtEth(detail.priceWei, 8)} />
        <Stat label="Raised" value={fmtEth(detail.realEthReserves, 4)} />
        <Stat label="Migration" value={migrationLabel} />
        <Stat label="Virtual ETH" value={fmtEth(detail.virtualEthReserves, 4)} />
        <Stat label="Virtual tokens" value={fmtTokens(detail.virtualTokenReserves, detail.decimals)} />
        <Stat label="Real tokens" value={fmtTokens(detail.realTokenReserves, detail.decimals)} />
        <Stat label="Min buy" value={fmtEth(detail.minBuyEth, 4)} />
        <Stat label="Protocol fee" value={fmtPercentFromBps(detail.protocolFeeBps)} />
        <Stat label="Creator fee" value={fmtPercentFromBps(detail.creatorFeeBps)} />
        <Stat
          label="Anti-snipe"
          value={antiSnipeLabel}
          hint={detail.antiSnipeActive ? `Max ${fmtEth(detail.maxBuyEth)} per tx` : undefined}
        />
        <Stat label="Max per wallet" value={fmtEth(detail.maxBuyPerWallet)} />
        <Stat label="Cooldown" value={fmtDuration(detail.cooldownSeconds)} />
        <Stat label="Launched" value={fmtDate(detail.launchTime)} />
        <Stat
          label="Your buys"
          value={wallet.address ? fmtEth(userState?.boughtEth ?? null) : 'Connect wallet'}
        />
        <Stat
          label="Your last trade"
          value={userState?.lastTradeTimestamp ? fmtDate(userState.lastTradeTimestamp) : '—'}
        />
        <Stat label="Creator fees pending" value={fmtEth(detail.accumulatedCreatorFee)} />
      </dl>

      {hasPair && detail.pair && (
        <p className="text-xs text-muted-foreground mt-4">
          Graduation pair{' '}
          <a
            href={explorerAddressUrl(detail.pair)}
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono text-wolf-pink hover:underline"
          >
            {shortAddress(detail.pair)}
          </a>
        </p>
      )}
    </Panel>
  );
}
