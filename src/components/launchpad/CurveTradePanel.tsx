import { useEffect, useMemo, useRef, useState } from "react";
import { BigNumber, ethers, type ContractReceipt } from "ethers";
import { Zap } from "lucide-react";
import { toast } from "sonner";
import { CHAIN_CONFIG } from "@/config/contracts";
import { BONDING_CURVE_ABI, LAUNCH_TOKEN_ABI } from "@/config/launchpadAbis";
import { useDexContext } from "@/context/DexContext";
import {
  useAntiBotCheck,
  useCurveQuote,
  useCurveUserState,
  useTokenAllowance,
  useTokenBalance,
} from "@/hooks/useLaunchpad";
import {
  discountBps,
  type CurveDetail,
  type CurveTrade,
  type TradeSide,
} from "@/lib/launchpad/chain";
import { fmtEth, fmtPercentFromBps, fmtTokens, parseAmount } from "@/lib/launchpad/format";
import { sendLaunchpadTx } from "@/lib/launchpad/tx";
import { decodeRpcError } from "@/lib/rpc";
import { Field, Notice, Panel, inputClass, primaryButtonClass, secondaryButtonClass } from "./ui";

const QUICK_BUY_AMOUNTS = ["0.1", "0.5", "1", "2"];
const QUICK_SELL_PERCENTAGES = [25, 50, 75, 100];
const SLIPPAGE_PRESETS = [0.5, 1, 3, 5];
const DEFAULT_SLIPPAGE_PERCENT = 1;

// Memory also retains pending hashes if browser storage is unavailable for this session.
const pendingTrades = new Map<string, Set<string>>();
const tradeRequests = new Map<string, Promise<boolean>>();
const tradeHashPattern = /^0x[0-9a-f]{64}$/i;

function storageKey(token: string) {
  return `launchpad-trade-retry:${CHAIN_CONFIG.chainIdHex}:${token.toLowerCase()}`;
}

function readPendingTrades(token: string): string[] | null {
  try {
    const value = window.localStorage.getItem(storageKey(token));
    if (value === null) return [];
    const parsed: unknown = JSON.parse(value);
    if (
      !Array.isArray(parsed) ||
      !parsed.every((hash) => typeof hash === "string" && tradeHashPattern.test(hash))
    ) {
      return null;
    }
    return parsed.map((hash: string) => hash.toLowerCase());
  } catch {
    return null;
  }
}

function queueTrade(token: string, transactionHash: string): boolean {
  const key = token.toLowerCase();
  const hash = transactionHash.toLowerCase();
  const pending = pendingTrades.get(key) ?? new Set<string>();
  pending.add(hash);
  pendingTrades.set(key, pending);
  const stored = readPendingTrades(token);
  if (!stored) return false;
  try {
    window.localStorage.setItem(
      storageKey(token),
      JSON.stringify([...new Set([...stored, ...pending])]),
    );
    return true;
  } catch {
    return false;
  }
}

function removePendingTrade(token: string, transactionHash: string) {
  const key = token.toLowerCase();
  const hash = transactionHash.toLowerCase();
  const stored = readPendingTrades(token);
  if (stored) {
    try {
      const remaining = stored.filter((item) => item !== hash);
      if (remaining.length)
        window.localStorage.setItem(storageKey(token), JSON.stringify(remaining));
      else window.localStorage.removeItem(storageKey(token));
    } catch {
      // A stale saved hash can safely be retried later.
    }
  }
  pendingTrades.get(key)?.delete(hash);
}

function persistTradeWithRetry(transactionHash: string, token: string): Promise<boolean> {
  const hash = transactionHash.toLowerCase();
  const requestKey = `${token.toLowerCase()}:${hash}`;
  const existing = tradeRequests.get(requestKey);
  if (existing) return existing;

  const request = (async () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const response = await fetch("/api/public/launchpad-trades", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transactionHash: hash, token }),
        });
        if (response.ok) {
          const payload: unknown = await response.json();
          if (payload && typeof payload === "object") {
            const { indexed, trades } = payload as { indexed?: unknown; trades?: unknown };
            if (
              (typeof indexed === "number" && indexed > 0) ||
              (Array.isArray(trades) &&
                trades.some((trade: unknown) => {
                  if (!trade || typeof trade !== "object") return false;
                  const tx = (trade as { transaction_hash?: unknown }).transaction_hash;
                  return typeof tx === "string" && tx.toLowerCase() === hash;
                }))
            ) {
              removePendingTrade(token, hash);
              return true;
            }
          }
        }
        if (response.status >= 400 && response.status < 500 && response.status !== 404) break;
      } catch {
        // Retry network errors and invalid responses without discarding the hash.
      }
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 1_500 * (attempt + 1)));
    }
    return false;
  })().finally(() => tradeRequests.delete(requestKey));
  tradeRequests.set(requestKey, request);
  return request;
}

function warnPendingTrade(token: string, hash: string) {
  const stored = readPendingTrades(token)?.includes(hash.toLowerCase()) ?? false;
  toast.warning("Trade confirmed on-chain, but saving is pending", {
    id: `trade-save:${token.toLowerCase()}:${hash.toLowerCase()}`,
    duration: Infinity,
    description: stored
      ? `Transaction ${hash}. Saving will be retried when you revisit this token or reconnect; indexing is not guaranteed.`
      : `Transaction ${hash}. Browser storage is unavailable, so the retry may not survive a reload. Keep this hash; indexing is not guaranteed.`,
  });
}

function retryPendingTrade(token: string, hash: string, onSaved: () => void) {
  queueTrade(token, hash);
  void persistTradeWithRetry(hash, token).then((saved) => {
    if (saved) {
      toast.dismiss(`trade-save:${token.toLowerCase()}:${hash.toLowerCase()}`);
      onSaved();
    } else {
      warnPendingTrade(token, hash);
    }
  });
}

interface CurveTradePanelProps {
  detail: CurveDetail;
  onTraded: (trade?: CurveTrade) => void;
  initialBuyAmount?: string;
}

export default function CurveTradePanel({
  detail,
  onTraded,
  initialBuyAmount = "",
}: CurveTradePanelProps) {
  const { wallet } = useDexContext();
  const [slippagePercent, setSlippagePercent] = useState(DEFAULT_SLIPPAGE_PERCENT);
  const account = wallet.address;
  const [side, setSide] = useState<TradeSide>("buy");
  const [input, setInput] = useState(initialBuyAmount);
  const [pending, setPending] = useState<"trade" | "approve" | null>(null);
  const [lastRefund, setLastRefund] = useState<BigNumber | null>(null);
  const [initialBuyPending, setInitialBuyPending] = useState(initialBuyAmount !== "");
  const onTradedRef = useRef(onTraded);
  onTradedRef.current = onTraded;

  useEffect(() => {
    const token = detail.token;
    let active = true;
    const retryPending = () => {
      const pending = new Set([
        ...(pendingTrades.get(token.toLowerCase()) ?? []),
        ...(readPendingTrades(token) ?? []),
      ]);
      for (const hash of pending) {
        retryPendingTrade(token, hash, () => {
          if (active) onTradedRef.current();
        });
      }
    };
    retryPending();
    window.addEventListener("online", retryPending);
    return () => {
      active = false;
      window.removeEventListener("online", retryPending);
    };
  }, [detail.token]);

  const symbol = detail.symbol ?? "TOKEN";
  const feeBps =
    detail.protocolFeeBps === null || detail.creatorFeeBps === null
      ? null
      : detail.protocolFeeBps + detail.creatorFeeBps;
  const inputDecimals = side === "buy" ? 18 : detail.decimals;
  const amount = useMemo(() => parseAmount(input, inputDecimals), [input, inputDecimals]);

  const {
    data: quote,
    error: quoteError,
    isValidating: quoting,
  } = useCurveQuote(detail.curve, side, amount, feeBps);
  const { data: balance, mutate: mutateBalance } = useTokenBalance(detail.token, account);
  const { data: allowance, mutate: mutateAllowance } = useTokenAllowance(
    detail.token,
    account,
    detail.curve,
  );
  const { data: userState, mutate: mutateUserState } = useCurveUserState(detail.curve, account);
  const { data: antiBotAllowed } = useAntiBotCheck(account, side === "buy" ? amount : null);

  const quoteDetails = amount && quote ? quote : null;
  const quoteValue = quoteDetails?.amountOut ?? null;
  const slippageBps = Math.round(slippagePercent * 100);
  const minOut = quoteValue ? discountBps(quoteValue, slippageBps) : null;
  const needsApproval = side === "sell" && !!amount && !!allowance && allowance.lt(amount);
  const isInitialBuyStep = initialBuyPending && side === "buy";

  const priceImpactPct = useMemo(() => {
    if (
      !amount ||
      !quoteValue ||
      !detail.virtualEthReserves ||
      !detail.virtualTokenReserves ||
      detail.virtualTokenReserves.isZero() ||
      detail.virtualEthReserves.isZero() ||
      feeBps === null
    ) {
      return null;
    }
    const vEth = Number(ethers.utils.formatEther(detail.virtualEthReserves));
    const vTok = Number(ethers.utils.formatUnits(detail.virtualTokenReserves, detail.decimals));
    if (!(vEth > 0 && vTok > 0)) return null;
    const spot = vEth / vTok;
    if (side === "buy") {
      const effectivePay = quoteDetails?.estimatedEthSpent ?? amount;
      const dx = Number(ethers.utils.formatEther(effectivePay)) * (1 - feeBps / 10_000);
      const dy = Number(ethers.utils.formatUnits(quoteValue, detail.decimals));
      if (!(dy < vTok)) return null;
      const after = (vEth + dx) / (vTok - dy);
      return ((after - spot) / spot) * 100;
    }
    const dxTok = Number(ethers.utils.formatUnits(amount, detail.decimals));
    const dyEthGross =
      Number(ethers.utils.formatEther(quoteValue)) / Math.max(0.0001, 1 - feeBps / 10_000);
    if (!(dyEthGross < vEth)) return null;
    const after = (vEth - dyEthGross) / (vTok + dxTok);
    return ((after - spot) / spot) * 100;
  }, [
    amount,
    quoteDetails?.estimatedEthSpent,
    quoteValue,
    detail.virtualEthReserves,
    detail.virtualTokenReserves,
    detail.decimals,
    feeBps,
    side,
  ]);

  const quoteText = (() => {
    if (!amount) return "—";
    if (!quoteValue) return quoting ? "Quoting…" : "—";
    return side === "buy"
      ? `${fmtTokens(quoteValue, detail.decimals, 4)} ${symbol}`
      : fmtEth(quoteValue, 6);
  })();
  const minText = minOut
    ? side === "buy"
      ? `${fmtTokens(minOut, detail.decimals, 4)} ${symbol}`
      : fmtEth(minOut, 6)
    : "—";

  const getBlockReason = (): string | null => {
    if (!account || !wallet.signer) return "Connect your wallet to trade.";
    if (wallet.chainId !== Number(CHAIN_CONFIG.chainIdHex))
      return "Switch your wallet to the supported network to trade.";
    if (detail.graduated === null || detail.paused === null || feeBps === null)
      return "Trading status or fees are unavailable. Retry when network data is available.";
    if (detail.graduated) return "This token has graduated. Trade it on the AMM instead.";
    if (detail.paused) return "Trading on this curve is paused by its owner.";
    if (!amount) return input.trim() ? "Enter a valid amount greater than zero." : null;
    if (side === "sell" && (!balance || !allowance))
      return "Token balance or allowance is unavailable. Please wait or retry.";
    if (side === "buy") {
      if (detail.realTokenReserves?.isZero() || quoteDetails?.remainingTokens?.isZero())
        return "No tokens remain on the bonding curve. This token is ready to graduate.";
      if (detail.minBuyEth && amount.lt(detail.minBuyEth))
        return `Minimum buy is ${fmtEth(detail.minBuyEth)}.`;
      if (
        detail.antiSnipeActive &&
        detail.maxBuyEth &&
        detail.maxBuyEth.gt(0) &&
        amount.gt(detail.maxBuyEth)
      ) {
        return `Anti-snipe limit: up to ${fmtEth(detail.maxBuyEth)} per transaction.`;
      }
      const alreadyBought = userState?.boughtEth ?? BigNumber.from(0);
      if (
        detail.antiSnipeActive &&
        detail.maxBuyPerWallet &&
        detail.maxBuyPerWallet.gt(0) &&
        alreadyBought.add(amount).gt(detail.maxBuyPerWallet)
      ) {
        return `Anti-snipe limit: up to ${fmtEth(detail.maxBuyPerWallet)} per wallet.`;
      }
      if (antiBotAllowed === false)
        return "The AntiBot check rejected this purchase for your wallet.";
    } else if (balance && amount.gt(balance)) {
      return "Amount exceeds your token balance.";
    }
    return null;
  };
  const blockReason = getBlockReason();

  const applyQuickAmount = (value: string | number) => {
    if (side === "buy") {
      setInput(String(value));
      return;
    }
    if (!balance) return;
    const scaled = balance.mul(Number(value)).div(100);
    setInput(ethers.utils.formatUnits(scaled, detail.decimals));
  };

  const handleTrade = async () => {
    const signer = wallet.signer;
    if (!signer || !amount || !minOut || minOut.isZero() || blockReason || quoting || quoteError)
      return;
    setPending("trade");
    setLastRefund(null);
    try {
      const curve = new ethers.Contract(detail.curve, BONDING_CURVE_ABI, signer);
      const receipt =
        side === "buy"
          ? await sendLaunchpadTx<ContractReceipt>("Buy", () =>
              curve.buy(minOut, { value: amount }),
            )
          : await sendLaunchpadTx<ContractReceipt>("Sell", () => curve.sell(amount, minOut));
      if (receipt) {
        let confirmedTrade: CurveTrade | undefined;
        const parsedCurveLogs = receipt.logs
          .filter((log) => log.address.toLowerCase() === detail.curve.toLowerCase())
          .map((log) => {
            try {
              return { log, parsed: curve.interface.parseLog(log) };
            } catch {
              return null;
            }
          })
          .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

        if (side === "buy") {
          const bought = parsedCurveLogs.find((entry) => entry.parsed.name === "Bought");
          if (bought) {
            const refunded = bought.parsed.args.ethRefunded as BigNumber;
            if (refunded?.gt(0)) setLastRefund(refunded);
            const ethSpent = (bought.parsed.args.ethIn as BigNumber).sub(refunded);
            confirmedTrade = {
              side: "buy",
              txHash: receipt.transactionHash.toLowerCase(),
              logIndex: bought.log.logIndex,
              account: String(bought.parsed.args.buyer),
              ethWei: ethSpent,
              ethRefundedWei: refunded,
              tokenAmount: bought.parsed.args.tokensOut as BigNumber,
              priceWei: bought.parsed.args.price as BigNumber,
              blockNumber: receipt.blockNumber,
              timestamp: Math.floor(Date.now() / 1_000),
            };
          }
        } else {
          const sold = parsedCurveLogs.find((entry) => entry.parsed.name === "Sold");
          if (sold) {
            confirmedTrade = {
              side: "sell",
              txHash: receipt.transactionHash.toLowerCase(),
              logIndex: sold.log.logIndex,
              account: String(sold.parsed.args.seller),
              ethWei: sold.parsed.args.ethOut as BigNumber,
              tokenAmount: sold.parsed.args.tokensIn as BigNumber,
              priceWei: sold.parsed.args.price as BigNumber,
              blockNumber: receipt.blockNumber,
              timestamp: Math.floor(Date.now() / 1_000),
            };
          }
        }

        // Queue before posting so a failed save can be retried on a later visit.
        retryPendingTrade(detail.token, receipt.transactionHash, () => onTraded());

        setInitialBuyPending(false);
        setInput("");
        void mutateBalance();
        void mutateAllowance();
        void mutateUserState();
        onTraded(confirmedTrade);
      }
    } finally {
      setPending(null);
    }
  };

  const handleApprove = async () => {
    const signer = wallet.signer;
    if (!signer || !amount || blockReason || !needsApproval) return;
    setPending("approve");
    try {
      const token = new ethers.Contract(detail.token, LAUNCH_TOKEN_ABI, signer);
      const receipt = await sendLaunchpadTx<ContractReceipt>("Approve", () =>
        token.approve(detail.curve, amount),
      );
      if (receipt) void mutateAllowance();
    } finally {
      setPending(null);
    }
  };

  const isDisabledMarket = detail.graduated === true || detail.paused === true;

  return (
    <>
      <Panel
        title="Trade"
        icon={<Zap className="h-5 w-5 text-wolf-pink" />}
        className="p-4 sm:p-4 [&>header]:mb-2"
      >
        <div className="mb-2 grid grid-cols-2 gap-2 rounded-xl bg-wolf-surface p-1">
          {(["buy", "sell"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={side === option}
              disabled={pending !== null}
              onClick={() => {
                setSide(option);
                setInitialBuyPending(false);
                setLastRefund(null);
                setInput("");
              }}
              className={`py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                side === option
                  ? option === "buy"
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                    : "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {option === "buy" ? "Buy" : "Sell"}
            </button>
          ))}
        </div>

        <Field
          id="trade-amount"
          label={side === "buy" ? `Pay (${CHAIN_CONFIG.symbol})` : `Sell (${symbol})`}
          hint={
            side === "sell" && balance
              ? `Balance ${fmtTokens(balance, detail.decimals, 4)} ${symbol}`
              : undefined
          }
        >
          <input
            id="trade-amount"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.0"
            value={input}
            onChange={(event) => setInput(event.target.value.replace(/,/g, "."))}
            disabled={isDisabledMarket || pending !== null}
            aria-describedby="trade-quote"
            className={`${inputClass} !px-3 !py-2`}
          />
        </Field>

        <div className="mt-1.5 flex flex-wrap gap-2">
          {(side === "buy" ? QUICK_BUY_AMOUNTS : QUICK_SELL_PERCENTAGES.map(String)).map(
            (value) => (
              <button
                key={value}
                type="button"
                onClick={() => applyQuickAmount(value)}
                disabled={isDisabledMarket || pending !== null}
                className="text-xs px-3 py-1 rounded-full bg-wolf-surface hover:bg-wolf-surface-hover border border-wolf-border/40 transition-colors disabled:opacity-50"
              >
                {side === "buy" ? `${value} ${CHAIN_CONFIG.symbol}` : `${value}%`}
              </button>
            ),
          )}
        </div>

        <dl
          id="trade-quote"
          className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-xl border border-wolf-border/30 bg-wolf-surface/60 p-2 text-xs"
        >
          <div className="min-w-0">
            <dt className="text-muted-foreground">You receive (est.)</dt>
            <dd className="break-words font-semibold">{quoteText}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-muted-foreground">Minimum received</dt>
            <dd className="break-words font-semibold">{minText}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-muted-foreground">Price impact (est.)</dt>
            <dd
              className={`font-semibold font-mono ${
                priceImpactPct === null
                  ? ""
                  : priceImpactPct >= 0
                    ? "text-emerald-400"
                    : "text-rose-400"
              }`}
            >
              {priceImpactPct === null
                ? "—"
                : `${priceImpactPct >= 0 ? "+" : ""}${priceImpactPct.toFixed(2)}%`}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-muted-foreground">Curve fees</dt>
            <dd className="font-semibold">{fmtPercentFromBps(feeBps)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-muted-foreground">Token trading</dt>
            <dd className="font-semibold">
              {detail.tradingEnabled === null
                ? "Unavailable"
                : detail.tradingEnabled
                  ? "Enabled"
                  : "Not enabled"}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-muted-foreground">Launch protection</dt>
            <dd className="font-semibold truncate">
              {detail.antiSnipeActive
                ? "Anti-snipe active"
                : detail.cooldownSeconds && detail.cooldownSeconds > 0
                  ? `${detail.cooldownSeconds}s cooldown`
                  : "Standard"}
            </dd>
          </div>
        </dl>

        {side === "buy" && quoteDetails?.isPartialFill && (
          <div className="mt-2">
            <Notice tone="warn">
              Partial fill: only {fmtTokens(quoteDetails.amountOut, detail.decimals, 4)} {symbol}{" "}
              remain on this curve.
              {quoteDetails.estimatedEthSpent && quoteDetails.estimatedRefund
                ? ` Est. spent: ${fmtEth(quoteDetails.estimatedEthSpent, 6)} · Est. refund: ${fmtEth(quoteDetails.estimatedRefund, 6)}.`
                : ""}{" "}
              Excess {CHAIN_CONFIG.symbol} is refunded automatically on-chain.
            </Notice>
          </div>
        )}
        {side === "buy" && !quoteDetails?.isPartialFill && (
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            If your buy reaches the end of the curve, it fills with the remaining tokens and the
            contract refunds any excess {CHAIN_CONFIG.symbol} automatically.
          </p>
        )}
        {lastRefund && lastRefund.gt(0) && (
          <div className="mt-2">
            <Notice tone="success">
              Partial fill completed. {fmtEth(lastRefund, 6)} was refunded to your wallet.
            </Notice>
          </div>
        )}

        <fieldset className="mt-2">
          <legend className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Slippage tolerance
          </legend>
          <div className="flex flex-wrap gap-2">
            {SLIPPAGE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                aria-pressed={slippagePercent === preset}
                disabled={pending !== null}
                onClick={() => setSlippagePercent(preset)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                  slippagePercent === preset
                    ? "bg-wolf-red/20 border-wolf-red/40 text-foreground"
                    : "bg-wolf-surface border-wolf-border/40 text-muted-foreground hover:text-foreground"
                }`}
              >
                {preset}%
              </button>
            ))}
          </div>
        </fieldset>

        <div className="mt-2 flex flex-col gap-2">
          {isInitialBuyStep && (
            <Notice>
              Step 2 of 2: confirm your initial buy of {input} {CHAIN_CONFIG.symbol}. This is a
              separate transaction from the token creation you already confirmed.
            </Notice>
          )}
          {needsApproval ? (
            <button
              type="button"
              onClick={() => void handleApprove()}
              disabled={!!blockReason || pending !== null}
              className={`${primaryButtonClass} !py-2`}
            >
              {pending === "approve" ? "Approving…" : `Approve ${symbol} for selling`}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleTrade()}
              disabled={
                !!blockReason ||
                !amount ||
                !minOut ||
                minOut.isZero() ||
                quoting ||
                pending !== null ||
                !!quoteError
              }
              className={`${primaryButtonClass} !py-2`}
            >
              {pending === "trade"
                ? "Confirm in wallet…"
                : isInitialBuyStep
                  ? `Confirm initial buy (step 2 of 2)`
                  : side === "buy"
                    ? `Buy ${symbol}`
                    : `Sell ${symbol}`}
            </button>
          )}

          {isInitialBuyStep && pending === null && (
            <button
              type="button"
              onClick={() => {
                setInitialBuyPending(false);
                setInput("");
              }}
              className={`${secondaryButtonClass} w-full`}
            >
              Skip initial buy
            </button>
          )}

          {side === "sell" && balance && (
            <button
              type="button"
              onClick={() => applyQuickAmount(100)}
              disabled={isDisabledMarket || balance.isZero() || pending !== null}
              className={`${secondaryButtonClass} w-full`}
            >
              Sell full balance
            </button>
          )}
        </div>
      </Panel>
      {(blockReason || (quoteError && amount) || detail.tradingEnabled === false) && (
        <div className="flex flex-col gap-2 [&>[role=alert]]:px-3 [&>[role=alert]]:py-2 [&>[role=status]]:px-3 [&>[role=status]]:py-2 [&>[role=status]]:text-xs">
          {blockReason && <Notice tone="warn">{blockReason}</Notice>}
          {quoteError && amount && <Notice tone="error">{decodeRpcError(quoteError)}</Notice>}
          {detail.tradingEnabled === false && (
            <Notice>
              Token trading is disabled. Trades may be rejected until the owner enables it.
            </Notice>
          )}
        </div>
      )}
    </>
  );
}
