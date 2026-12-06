import { useMemo, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { ethers } from 'ethers';
import { CHAIN_CONFIG, CONTRACTS } from '@/config/contracts';
import { timeAgo } from '@/lib/launchpad/activity';
import { isZeroAddress, type CurveActivity, type CurveDetail } from '@/lib/launchpad/chain';
import {
  explorerAddressUrl,
  fmtDate,
  fmtDuration,
  fmtEth,
  fmtPercentFromBps,
  fmtTokens,
  shortAddress,
} from '@/lib/launchpad/format';

type TabId = 'transactions' | 'holders' | 'community' | 'contract' | 'info';
type SideFilter = 'all' | 'buy' | 'sell' | 'whales';

const TABS: { id: TabId; label: string }[] = [
  { id: 'transactions', label: 'Transactions' },
  { id: 'holders', label: 'Top holders' },
  { id: 'community', label: 'Community' },
  { id: 'contract', label: 'Contract' },
  { id: 'info', label: 'Token info' },
];

const SIDE_FILTERS: { value: SideFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'buy', label: 'Buys' },
  { value: 'sell', label: 'Sells' },
  { value: 'whales', label: 'Whales >1 zkLTC' },
];

const MAX_ROWS = 50;
const MAX_HOLDER_ROWS = 20;
const WHALE_MIN_WEI = ethers.utils.parseEther('1');

export default function CurveActivityTabs({ detail, activity }: { detail: CurveDetail; activity: CurveActivity | undefined }) {
  const [tab, setTab] = useState<TabId>('transactions');

  return (
    <section aria-label="Token details" className="wolf-card rounded-2xl min-w-0">
      <div role="tablist" aria-label="Token details" className="flex gap-1 overflow-x-auto border-b border-wolf-border/30 px-3 pt-3">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls={`panel-${item.id}`}
            onClick={() => setTab(item.id)}
            className={`shrink-0 px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              tab === item.id
                ? 'border-wolf-pink text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="p-4">
        {tab === 'transactions' && <TransactionsTable detail={detail} activity={activity} />}
        {tab === 'holders' && <HoldersList detail={detail} activity={activity} />}
        {tab === 'community' && <CommunityPanel detail={detail} />}
        {tab === 'contract' && <ContractList detail={detail} />}
        {tab === 'info' && <TokenInfoList detail={detail} />}
      </div>
    </section>
  );
}

function TransactionsTable({ detail, activity }: { detail: CurveDetail; activity: CurveActivity | undefined }) {
  const [filter, setFilter] = useState<SideFilter>('all');
  const symbol = detail.symbol ?? 'TOKEN';
  const trades = activity?.trades;
  const rows = useMemo(
    () =>
      [...(trades ?? [])]
        .reverse()
        .filter((trade) => {
          if (filter === 'all') return true;
          if (filter === 'whales') return trade.ethWei.gte(WHALE_MIN_WEI);
          return trade.side === filter;
        })
        .slice(0, MAX_ROWS),
    [trades, filter],
  );

  if (!activity) return <p className="text-sm text-muted-foreground">Loading trades…</p>;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div role="group" aria-label="Filter transactions" className="inline-flex gap-1 rounded-lg bg-wolf-surface p-1">
          {SIDE_FILTERS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={filter === option.value}
              onClick={() => setFilter(option.value)}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                filter === option.value ? 'bg-wolf-red/20 text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-muted-foreground">
          {rows.length} of {activity.trades.length} shown
        </span>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No trades in the last 7 days.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-xs">
            <caption className="sr-only">Recent bonding curve trades</caption>
            <thead>
              <tr className="text-left text-muted-foreground border-b border-wolf-border/30">
                <th scope="col" className="py-2 pr-3 font-medium">Side</th>
                <th scope="col" className="py-2 pr-3 font-medium">Amount</th>
                <th scope="col" className="py-2 pr-3 font-medium">Value</th>
                <th scope="col" className="py-2 pr-3 font-medium">Price</th>
                <th scope="col" className="py-2 pr-3 font-medium">Trader</th>
                <th scope="col" className="py-2 pr-3 font-medium">Time</th>
                <th scope="col" className="py-2 font-medium">
                  <span className="sr-only">Transaction</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((trade, index) => (
                <tr key={`${trade.txHash}-${index}`} className="border-b border-wolf-border/20">
                  <td className="py-2 pr-3">
                    <span className={`font-semibold ${trade.side === 'buy' ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {trade.side === 'buy' ? 'BUY' : 'SELL'}
                    </span>
                  </td>
                  <td className="py-2 pr-3 font-mono">
                    {fmtTokens(trade.tokenAmount, detail.decimals, 2)} {symbol}
                  </td>
                  <td className="py-2 pr-3 font-mono">{fmtEth(trade.ethWei, 4)}</td>
                  <td className="py-2 pr-3 font-mono">{fmtEth(trade.priceWei, 8)}</td>
                  <td className="py-2 pr-3">
                    <a
                      href={explorerAddressUrl(trade.account)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-wolf-pink hover:underline"
                    >
                      {shortAddress(trade.account)}
                    </a>
                  </td>
                  <td className="py-2 pr-3 text-muted-foreground whitespace-nowrap">{timeAgo(trade.timestamp)}</td>
                  <td className="py-2">
                    <a
                      href={`${CHAIN_CONFIG.blockExplorer}/tx/${trade.txHash}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open transaction ${shortAddress(trade.txHash)}`}
                      className="text-wolf-pink hover:opacity-80"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function HoldersList({ detail, activity }: { detail: CurveDetail; activity: CurveActivity | undefined }) {
  const symbol = detail.symbol ?? 'TOKEN';
  if (!activity) return <p className="text-sm text-muted-foreground">Loading holders…</p>;
  if (activity.holders.length === 0) {
    return <p className="text-sm text-muted-foreground">No holders seen in the last 7 days.</p>;
  }

  return (
    <div>
      <p className="text-xs text-muted-foreground mb-2">
        Balances are read on-chain for addresses that received tokens in the last 7 days.
      </p>
      <ol className="divide-y divide-wolf-border/20">
        {activity.holders.slice(0, MAX_HOLDER_ROWS).map((holder, index) => {
          const share =
            detail.totalSupply && !detail.totalSupply.isZero()
              ? Number(holder.balance.mul(10_000).div(detail.totalSupply).toString()) / 100
              : null;
          return (
            <li key={holder.address} className="flex items-center gap-3 py-2 text-xs">
              <span className="w-6 font-mono text-muted-foreground">{index + 1}</span>
              <a
                href={explorerAddressUrl(holder.address)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-w-0 font-mono text-wolf-pink hover:underline"
              >
                {shortAddress(holder.address)}
              </a>
              <span className="font-mono">
                {fmtTokens(holder.balance, detail.decimals, 2)} {symbol}
              </span>
              <span className="w-16 text-right text-muted-foreground">
                {share === null ? '—' : `${share.toFixed(2)}%`}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function CommunityPanel({ detail }: { detail: CurveDetail }) {
  const hasCreator = Boolean(detail.creator) && !isZeroAddress(detail.creator);

  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted-foreground">No community links have been added for this token yet.</p>
      {hasCreator && (
        <p className="text-xs text-muted-foreground">
          Creator:{' '}
          <a
            href={explorerAddressUrl(detail.creator)}
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono text-wolf-pink hover:underline"
          >
            {shortAddress(detail.creator)}
          </a>
        </p>
      )}
    </div>
  );
}

function ContractList({ detail }: { detail: CurveDetail }) {
  const rows: { label: string; address: string | null }[] = [
    { label: 'Token', address: detail.token },
    { label: 'Bonding curve', address: detail.curve },
    { label: 'Creator', address: detail.creator },
    { label: 'Token owner', address: detail.tokenOwner },
    { label: 'Curve owner', address: detail.curveOwner },
    { label: 'Fee recipient', address: detail.feeRecipient },
    { label: 'Graduation pair', address: detail.pair },
    { label: 'Launchpad factory', address: CONTRACTS.LAUNCHPAD_FACTORY },
    { label: 'Anti-bot manager', address: CONTRACTS.ANTI_BOT_MANAGER },
    { label: 'Fee manager', address: CONTRACTS.FEE_MANAGER },
    { label: 'Referral system', address: CONTRACTS.REFERRAL_SYSTEM },
    { label: 'LP locker', address: CONTRACTS.LP_LOCKER },
  ];

  return (
    <dl className="divide-y divide-wolf-border/20">
      {rows.map((row) => (
        <div key={row.label} className="flex flex-wrap justify-between gap-2 py-2 text-xs">
          <dt className="text-muted-foreground">{row.label}</dt>
          <dd className="min-w-0">
            {row.address && !isZeroAddress(row.address) ? (
              <a
                href={explorerAddressUrl(row.address)}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-wolf-pink hover:underline break-all"
              >
                {row.address}
              </a>
            ) : (
              <span className="text-muted-foreground">—</span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function TokenInfoList({ detail }: { detail: CurveDetail }) {
  const symbol = detail.symbol ?? 'TOKEN';
  const rows: [string, string][] = [
    ['Name', detail.name ?? '—'],
    ['Symbol', symbol],
    ['Decimals', String(detail.decimals)],
    ['Total supply', `${fmtTokens(detail.totalSupply, detail.decimals, 0)} ${symbol}`],
    ['Launched', fmtDate(detail.launchTime)],
    ['Token trading', detail.tradingEnabled ? 'Enabled' : detail.tradingEnabled === false ? 'Not enabled' : '—'],
    ['Protocol fee', fmtPercentFromBps(detail.protocolFeeBps)],
    ['Creator fee', fmtPercentFromBps(detail.creatorFeeBps)],
    ['Max fee', fmtPercentFromBps(detail.maxFeeBps)],
    ['Min buy', fmtEth(detail.minBuyEth, 4)],
    ['Max per wallet', fmtEth(detail.maxBuyPerWallet)],
    [
      'Anti-snipe',
      detail.antiSnipeActive === null
        ? '—'
        : detail.antiSnipeActive
          ? `Active (${fmtDuration(detail.antiSnipeDuration)})`
          : 'Inactive',
    ],
    ['Cooldown', fmtDuration(detail.cooldownSeconds)],
    ['Creator fees pending', fmtEth(detail.accumulatedCreatorFee)],
    [
      'Migration',
      detail.graduated
        ? 'Graduated'
        : detail.graduationReady
          ? 'Ready'
          : detail.migrationInProgress
            ? 'In progress'
            : 'Not ready',
    ],
  ];

  return (
    <dl className="grid sm:grid-cols-2 gap-x-6">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-3 py-2 text-xs border-b border-wolf-border/20">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-mono text-right min-w-0 truncate">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
