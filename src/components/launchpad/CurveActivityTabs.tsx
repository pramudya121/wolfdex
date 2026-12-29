import { useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import { useNativeUsdPrice } from "@/hooks/useLtcUsdPrice";
import { CHAIN_CONFIG, CONTRACTS } from "@/config/contracts";
import { timeAgo } from "@/lib/launchpad/activity";
import { isZeroAddress, type CurveActivity, type CurveDetail } from "@/lib/launchpad/chain";
import { useLaunchpadComments } from "@/hooks/useLaunchpadComments";
import { useLaunchpadHolders } from "@/hooks/useLaunchpadHolders";
import TopHolders from "@/components/dex/market/TopHolders";
import CurveCommentsPanel from "./CurveCommentsPanel";
import {
  explorerAddressUrl,
  fmtDate,
  fmtDuration,
  fmtEth,
  fmtPercentFromBps,
  fmtTokens,
  fmtUsd,
  shortAddress,
  weiToUsd,
} from "@/lib/launchpad/format";

type TabId = "transactions" | "comments" | "holders" | "contract" | "info";
type SideFilter = "all" | "buy" | "sell";

const TABS: { id: TabId; label: string }[] = [
  { id: "transactions", label: "Transactions" },
  { id: "comments", label: "Comments" },
  { id: "holders", label: "Top holders" },
  { id: "contract", label: "Contract" },
  { id: "info", label: "Token info" },
];

const SIDE_FILTERS: { value: SideFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "buy", label: "Buys" },
  { value: "sell", label: "Sells" },
];

const MAX_ROWS = 50;

export default function CurveActivityTabs({
  detail,
  activity,
  activityUnavailable,
}: {
  detail: CurveDetail;
  activity: CurveActivity | undefined;
  activityUnavailable: boolean;
}) {
  const [tab, setTab] = useState<TabId>("transactions");
  const {
    comments,
    isLoading: commentsLoading,
    error: commentsError,
    refresh: refreshComments,
    postComment,
    deleteComment,
  } = useLaunchpadComments(detail.token);

  return (
    <section aria-label="Token details" className="wolf-card rounded-2xl min-w-0">
      <div
        role="tablist"
        aria-label="Token details"
        className="flex gap-1 overflow-x-auto border-b border-wolf-border/30 px-3 pt-3"
      >
        {TABS.map((item) => {
          const label =
            item.id === "comments" && comments.length > 0
              ? `${item.label} (${comments.length})`
              : item.label;
          return (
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
                  ? "border-wolf-pink text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="p-4">
        {tab === "transactions" && (
          <TransactionsTable
            detail={detail}
            activity={activity}
            activityUnavailable={activityUnavailable}
          />
        )}
        {tab === "comments" && (
          <CurveCommentsPanel
            detail={detail}
            comments={comments}
            isLoading={commentsLoading}
            error={commentsError}
            onRefresh={() => void refreshComments()}
            onPost={postComment}
            onDelete={deleteComment}
          />
        )}
        {tab === "holders" && <LaunchpadHoldersList detail={detail} />}
        {tab === "contract" && <ContractList detail={detail} />}
        {tab === "info" && <TokenInfoList detail={detail} />}
      </div>
    </section>
  );
}

function TransactionsTable({
  detail,
  activity,
  activityUnavailable,
}: {
  detail: CurveDetail;
  activity: CurveActivity | undefined;
  activityUnavailable: boolean;
}) {
  const [filter, setFilter] = useState<SideFilter>("all");
  const usdPerNative = useNativeUsdPrice();
  const symbol = detail.symbol ?? "TOKEN";
  const trades = activity?.trades;
  const buyCount = useMemo(
    () => (trades ?? []).filter((trade) => trade.side === "buy").length,
    [trades],
  );
  const sellCount = (trades?.length ?? 0) - buyCount;
  const rows = useMemo(
    () =>
      [...(trades ?? [])]
        .reverse()
        .filter((trade) => filter === "all" || trade.side === filter)
        .slice(0, MAX_ROWS),
    [trades, filter],
  );

  if (!activity)
    return (
      <p className="text-sm text-muted-foreground" role="status">
        {activityUnavailable
          ? "Trades are unavailable. Use Retry activity above."
          : "Loading trades…"}
      </p>
    );

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div
          role="group"
          aria-label="Filter transactions"
          className="inline-flex gap-1 rounded-lg bg-wolf-surface p-1"
        >
          {SIDE_FILTERS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={filter === option.value}
              onClick={() => setFilter(option.value)}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                filter === option.value
                  ? "bg-wolf-red/20 text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {option.label}
              {option.value === "buy" && buyCount > 0 ? ` (${buyCount})` : ""}
              {option.value === "sell" && sellCount > 0 ? ` (${sellCount})` : ""}
            </button>
          ))}
        </div>
        <span className="text-xs text-muted-foreground">
          {rows.length} of {activity.trades.length} shown
        </span>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {activity.partial && !activity.fullHistory
            ? "No trades in the cached snapshot. On-chain activity is syncing."
            : "No matching trades yet."}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-xs tabular-nums">
            <caption className="sr-only">Recent bonding curve trades</caption>
            <thead>
              <tr className="text-left text-muted-foreground border-b border-wolf-border/30">
                <th scope="col" className="py-2 pr-3 font-medium">
                  Side
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Tokens
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Size ({CHAIN_CONFIG.symbol})
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Value (USD)
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Price (USD)
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Trader
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Time
                </th>
                <th scope="col" className="py-2 font-medium">
                  <span className="sr-only">Transaction</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((trade) => {
                const isCreator = trade.account.toLowerCase() === detail.creator.toLowerCase();
                const isPartialFill = trade.side === "buy" && Boolean(trade.ethRefundedWei?.gt(0));
                return (
                  <tr
                    key={`${trade.txHash.toLowerCase()}:${trade.logIndex}`}
                    className="border-b border-wolf-border/20"
                  >
                    <td className="py-2 pr-3 whitespace-nowrap">
                      <span
                        className={`font-semibold ${trade.side === "buy" ? "text-emerald-400" : "text-rose-400"}`}
                      >
                        {trade.side === "buy" ? "BUY" : "SELL"}
                      </span>
                      {isPartialFill && (
                        <span className="ml-1.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                          PARTIAL
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3 font-mono whitespace-nowrap">
                      {fmtTokens(trade.tokenAmount, detail.decimals, 2)} {symbol}
                    </td>
                    <td className="py-2 pr-3 font-mono whitespace-nowrap">
                      <div>{fmtEth(trade.ethWei, 4)}</div>
                      {isPartialFill && trade.ethRefundedWei && (
                        <div className="text-[10px] text-amber-300/90">
                          Refunded {fmtEth(trade.ethRefundedWei, 4)}
                        </div>
                      )}
                    </td>
                    <td className="py-2 pr-3 font-mono whitespace-nowrap">
                      {fmtUsd(weiToUsd(trade.ethWei, usdPerNative))}
                    </td>
                    <td className="py-2 pr-3 font-mono whitespace-nowrap">
                      {fmtUsd(weiToUsd(trade.priceWei, usdPerNative))}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      <a
                        href={explorerAddressUrl(trade.account)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-wolf-pink hover:underline"
                      >
                        {shortAddress(trade.account)}
                      </a>
                      {isCreator && (
                        <span className="ml-1.5 rounded bg-wolf-pink/15 px-1.5 py-0.5 text-[10px] font-semibold text-wolf-pink">
                          DEV
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-muted-foreground whitespace-nowrap">
                      {timeAgo(trade.timestamp)}
                    </td>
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
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function LaunchpadHoldersList({ detail }: { detail: CurveDetail }) {
  const { holders, loading, error, refresh } = useLaunchpadHolders(detail.token);
  return (
    <TopHolders
      holders={holders}
      loading={loading}
      error={error}
      symbol={detail.symbol ?? "TOKEN"}
      decimals={detail.decimals}
      onRefresh={() => void refresh()}
    />
  );
}

function ContractList({ detail }: { detail: CurveDetail }) {
  const rows: { label: string; address: string | null }[] = [
    { label: "Token", address: detail.token },
    { label: "Bonding curve", address: detail.curve },
    { label: "Creator", address: detail.creator },
    { label: "Token owner", address: detail.tokenOwner },
    { label: "Curve owner", address: detail.curveOwner },
    { label: "Fee recipient", address: detail.feeRecipient },
    { label: "Graduation pair", address: detail.pair },
    { label: "Launchpad factory", address: CONTRACTS.LAUNCHPAD_FACTORY },
    { label: "Anti-bot manager", address: CONTRACTS.ANTI_BOT_MANAGER },
    { label: "Fee manager", address: CONTRACTS.FEE_MANAGER },
    { label: "Referral system", address: CONTRACTS.REFERRAL_SYSTEM },
    { label: "LP locker", address: CONTRACTS.LP_LOCKER },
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
  const symbol = detail.symbol ?? "TOKEN";
  const rows: [string, string][] = [
    ["Name", detail.name ?? "—"],
    ["Symbol", symbol],
    ["Decimals", String(detail.decimals)],
    ["Minted supply (ERC-20)", `${fmtTokens(detail.totalSupply, detail.decimals, 0)} ${symbol}`],
    [
      "Curve reference supply",
      `${fmtTokens(detail.curveTotalSupply, detail.decimals, 0)} ${symbol}`,
    ],
    ["Launched", fmtDate(detail.launchTime)],
    [
      "Token trading",
      detail.tradingEnabled ? "Enabled" : detail.tradingEnabled === false ? "Not enabled" : "—",
    ],
    ["Protocol fee", fmtPercentFromBps(detail.protocolFeeBps)],
    ["Creator fee", fmtPercentFromBps(detail.creatorFeeBps)],
    ["Max fee", fmtPercentFromBps(detail.maxFeeBps)],
    ["Min buy", fmtEth(detail.minBuyEth, 4)],
    ["Max per wallet", fmtEth(detail.maxBuyPerWallet)],
    [
      "Anti-snipe",
      detail.antiSnipeActive === null
        ? "—"
        : detail.antiSnipeActive
          ? `Active (${fmtDuration(detail.antiSnipeDuration)})`
          : "Inactive",
    ],
    ["Cooldown", fmtDuration(detail.cooldownSeconds)],
    ["Creator fees pending", fmtEth(detail.accumulatedCreatorFee)],
    [
      "Migration",
      detail.graduated
        ? "Graduated"
        : detail.graduationReady
          ? "Ready"
          : detail.migrationInProgress
            ? "In progress"
            : "Not ready",
    ],
  ];

  return (
    <dl className="grid sm:grid-cols-2 gap-x-6">
      {rows.map(([label, value]) => (
        <div
          key={label}
          className="flex justify-between gap-3 py-2 text-xs border-b border-wolf-border/20"
        >
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-mono text-right min-w-0 truncate">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
