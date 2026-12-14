import { useMemo, useState } from "react";
import { BigNumber, ethers, type ContractReceipt } from "ethers";
import { Zap } from "lucide-react";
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
import { discountBps, type CurveDetail, type TradeSide } from "@/lib/launchpad/chain";
import { fmtEth, fmtPercentFromBps, fmtTokens, parseAmount } from "@/lib/launchpad/format";
import { sendLaunchpadTx } from "@/lib/launchpad/tx";
import { decodeRpcError } from "@/lib/rpc";
import { Field, Notice, Panel, inputClass, primaryButtonClass, secondaryButtonClass } from "./ui";

const QUICK_BUY_AMOUNTS = ["0.1", "0.5", "1", "2"];
const QUICK_SELL_PERCENTAGES = [25, 50, 75, 100];
const SLIPPAGE_PRESETS = [0.5, 1, 3, 5];
const DEFAULT_SLIPPAGE_PERCENT = 1;

interface CurveTradePanelProps {
  detail: CurveDetail;
  onTraded: () => void;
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

  const quoteValue = amount && quote ? quote : null;
  const slippageBps = Math.round(slippagePercent * 100);
  const minOut = quoteValue ? discountBps(quoteValue, slippageBps) : null;
  const needsApproval = side === "sell" && !!amount && !!allowance && allowance.lt(amount);
  const isInitialBuyStep = initialBuyPending && side === "buy";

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
        if (side === "buy") {
          const boughtEvent = receipt.logs
            .filter((log) => log.address.toLowerCase() === detail.curve.toLowerCase())
            .map((log) => {
              try {
                return curve.interface.parseLog(log);
              } catch {
                return null;
              }
            })
            .find((event) => event?.name === "Bought");
          const refunded = boughtEvent?.args?.ethRefunded as BigNumber | undefined;
          if (refunded?.gt(0)) setLastRefund(refunded);
        }
        void fetch("/api/public/launchpad-trades", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transactionHash: receipt.transactionHash, token: detail.token }),
        }).catch(() => undefined);
        setInitialBuyPending(false);
        setInput("");
        void mutateBalance();
        void mutateAllowance();
        void mutateUserState();
        onTraded();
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
                setInput("");
              }}
              className={`py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                side === option
                  ? "bg-wolf-red/20 text-foreground border border-wolf-red/40"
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
          <div className="min-w-0 col-span-2">
            <dt className="text-muted-foreground">Launch protection</dt>
            <dd className="font-semibold">
              {detail.antiSnipeActive
                ? "Anti-sniping active"
                : detail.cooldownSeconds && detail.cooldownSeconds > 0
                  ? `${detail.cooldownSeconds}s trade cooldown`
                  : "Standard curve protection"}
            </dd>
          </div>
        </dl>

        {side === "buy" && (
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            If your buy reaches the end of the curve, it fills with the remaining tokens and the
            contract refunds any excess {CHAIN_CONFIG.symbol} automatically.
          </p>
        )}
        {lastRefund && lastRefund.gt(0) && (
          <div className="mt-2">
            <Notice tone="success">
              Partial fill completed. {fmtEth(lastRefund)} {CHAIN_CONFIG.symbol} was refunded to
              your wallet.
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
