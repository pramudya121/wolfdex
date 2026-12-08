import { openWalletModal } from "@/lib/openWallet";
import { createFileRoute } from "@tanstack/react-router";
import { Suspense, useCallback, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import TerminalChart from "@/components/dex/TerminalChart";
import { CONTRACTS, NATIVE_TOKEN, TOKENS, type TokenInfo } from "@/config/contracts";
import { lazyWithRetry } from "@/lib/lazyWithRetry";
import { motion } from "framer-motion";
import LivePriceTicker from "@/components/dex/LivePriceTicker";
import RouteSkeleton from "@/components/dex/ui/RouteSkeleton";
import { useDexContext } from "@/context/DexContext";
import { useLimitOrders } from "@/hooks/useLimitOrders";
import { useTokenResolver } from "@/hooks/useTokenResolver";

const SwapCard = lazyWithRetry(() => import("@/components/dex/SwapCard"));
const LimitOrderCard = lazyWithRetry(() => import("@/components/dex/LimitOrderCard"));
const OpenOrdersList = lazyWithRetry(() => import("@/components/dex/OpenOrdersList"));

export const Route = createFileRoute("/swap")({
  loader: () => {
    if (typeof window !== "undefined") {
      void import("@/components/dex/SwapCard").catch(() => {});
    }
  },
  validateSearch: (search: Record<string, unknown>): { to?: string; from?: string } => ({
    to: typeof search.to === "string" ? search.to : undefined,
    from: typeof search.from === "string" ? search.from : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Swap & Limit Orders — WolfDex" },
      {
        name: "description",
        content:
          "Swap tokens instantly or place limit orders that auto-execute when your target price is hit. 0.3% fees on LitVM.",
      },
      { property: "og:title", content: "Swap & Limit Orders — WolfDex" },
      {
        property: "og:description",
        content:
          "Swap instantly or set limit orders that fill themselves when price hits your target.",
      },
    ],
  }),
  component: SwapPage,
});

type Tab = "swap" | "limit";

function preloadLimitTab() {
  void import("@/components/dex/LimitOrderCard").catch(() => {});
  void import("@/components/dex/OpenOrdersList").catch(() => {});
}

function SwapPage() {
  const { wallet, dex, txHistory } = useDexContext();
  const { to: toParam, from: fromParam } = Route.useSearch();
  const { resolve } = useTokenResolver();
  const limitOrders = useLimitOrders(wallet.address, wallet.signer);
  const [tab, setTab] = useState<Tab>("swap");

  const defaultTo = TOKENS.find((token) => token.symbol === "WDEX") ?? TOKENS[1];
  const initialTo = toParam ? resolve(toParam) : defaultTo;
  const initialFrom = fromParam ? resolve(fromParam) : NATIVE_TOKEN;
  const [chartTokens, setChartTokens] = useState<{ from: TokenInfo; to: TokenInfo }>({
    from: initialFrom ?? NATIVE_TOKEN,
    to: initialTo ?? defaultTo,
  });
  const onTokensChange = useCallback((from: TokenInfo, to: TokenInfo) => {
    setChartTokens({ from, to });
  }, []);
  const getPairAddress = dex.getPairAddress;
  const getPairInfo = dex.getPairInfo;
  const [chartPair, setChartPair] = useState<string | null>(null);
  const [chartSymbols, setChartSymbols] = useState<{ base: string; quote: string } | null>(null);
  const [chartSpotPrice, setChartSpotPrice] = useState<number | null>(null);
  const [chartInvert, setChartInvert] = useState(false);
  const [chartLoading, setChartLoading] = useState(true);
  const [chartUnavailable, setChartUnavailable] = useState(false);
  const [chartRetry, setChartRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setChartLoading(true);
    setChartUnavailable(false);
    setChartPair(null);
    setChartSymbols(null);
    setChartSpotPrice(null);
    const timeoutId = window.setTimeout(() => {
      if (!active) return;
      setChartPair(null);
      setChartSymbols(null);
      setChartSpotPrice(null);
      setChartLoading(false);
      setChartUnavailable(true);
    }, 15_000);
    const fromAddress = chartTokens.from.isNative ? CONTRACTS.WETH : chartTokens.from.address;
    const toAddress = chartTokens.to.isNative ? CONTRACTS.WETH : chartTokens.to.address;
    if (!fromAddress || !toAddress) {
      window.clearTimeout(timeoutId);
      setChartPair(null);
      setChartSymbols(null);
      setChartSpotPrice(null);
      setChartLoading(false);
      return;
    }
    Promise.all([getPairAddress(fromAddress, toAddress)])
      .then(async ([pair]) => {
        if (!active) return;
        if (!pair || /^0x0{40}$/i.test(pair)) {
          window.clearTimeout(timeoutId);
          setChartPair(null);
          setChartSymbols(null);
          setChartSpotPrice(null);
          setChartLoading(false);
          return;
        }
        const pairInfo = await getPairInfo(pair);
        if (!active) return;
        if (!pairInfo) {
          window.clearTimeout(timeoutId);
          setChartPair(null);
          setChartSymbols(null);
          setChartSpotPrice(null);
          setChartLoading(false);
          return;
        }
        window.clearTimeout(timeoutId);
        const toIsToken0 = pairInfo.token0.toLowerCase() === toAddress.toLowerCase();
        const token0 = toIsToken0 ? chartTokens.to : chartTokens.from;
        const token1 = toIsToken0 ? chartTokens.from : chartTokens.to;
        const reserve0 = Number(pairInfo.reserve0) * 10 ** (18 - token0.decimals);
        const reserve1 = Number(pairInfo.reserve1) * 10 ** (18 - token1.decimals);
        const spotPrice = reserve0 > 0 && reserve1 > 0 ? reserve1 / reserve0 : null;
        setChartSpotPrice(spotPrice !== null && Number.isFinite(spotPrice) ? spotPrice : null);
        setChartInvert(!toIsToken0);
        setChartSymbols({
          base: token0.symbol,
          quote: token1.symbol,
        });
        setChartPair(pair);
        setChartLoading(false);
      })
      .catch(() => {
        if (active) {
          window.clearTimeout(timeoutId);
          setChartPair(null);
          setChartSymbols(null);
          setChartSpotPrice(null);
          setChartLoading(false);
          setChartUnavailable(true);
        }
      });
    return () => {
      active = false;
      window.clearTimeout(timeoutId);
    };
  }, [getPairAddress, getPairInfo, chartTokens, chartRetry]);

  // Wrap swap to record into the global TX history.
  const swap: typeof dex.swap = async (
    from,
    to,
    amountIn,
    amountOut,
    slippagePct,
    deadlineMinutes,
    routePath,
  ) => {
    const hash = await dex.swap(
      from,
      to,
      amountIn,
      amountOut,
      slippagePct,
      deadlineMinutes,
      routePath,
    );
    if (hash && wallet.address) {
      const isWrap = from.symbol === "ETH" && to.symbol === "WETH";
      const isUnwrap = from.symbol === "WETH" && to.symbol === "ETH";
      const kind = isWrap ? "wrap" : isUnwrap ? "unwrap" : "swap";
      const summary = `${parseFloat(amountIn).toFixed(4)} ${from.symbol} → ${parseFloat(amountOut).toFixed(4)} ${to.symbol}`;
      txHistory.add({
        hash,
        kind,
        summary,
        account: wallet.address,
        status: "success",
        chainId: wallet.chainId,
      });
    }
    return hash!;
  };

  // NOTE: limit-order auto-execution watcher is mounted globally in __root.tsx
  // (GlobalLimitWatcher) so orders keep filling on every page, not just /swap.

  return (
    <>
      <LivePriceTicker />
      <div className="relative flex min-h-[70vh] w-full flex-col items-center px-3 pt-4 sm:px-4 sm:pt-8">
        {/* Premium ambient glows — no JS, GPU-only blur */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[700px] h-[400px] pointer-events-none -z-10">
          <div
            className="absolute inset-0 rounded-full bg-wolf-pink/10 blur-3xl animate-pulse"
            style={{ animationDuration: "6s" }}
          />
          <div
            className="absolute inset-x-20 top-10 bottom-10 rounded-full bg-wolf-gold/10 blur-3xl animate-pulse"
            style={{ animationDuration: "8s", animationDelay: "2s" }}
          />
        </div>

        <div className="flex flex-col gap-4 border-b border-wolf-border/30 pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-wolf-pink">
              <span className="size-1.5 rounded-full bg-wolf-green" /> LitVM LiteForge · DEX
            </div>
            <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Trade WOLFDEX</h1>
            <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">
              Swap tokens at the best available route or set a limit order for your target price.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full border border-wolf-border/40 bg-wolf-surface/70 px-3 py-1.5 text-muted-foreground">
              0.3% pool fee
            </span>
            <span className="rounded-full border border-wolf-border/40 bg-wolf-surface/70 px-3 py-1.5 text-muted-foreground">
              Smart routing
            </span>
            <span className="rounded-full border border-wolf-border/40 bg-wolf-surface/70 px-3 py-1.5 text-muted-foreground">
              LitVM · 4441
            </span>
          </div>
        </div>

        {/* Tabs */}
        <div className="inline-flex p-1 rounded-full bg-wolf-surface/60 border border-wolf-border/30 mb-5 relative z-10">
          {(["swap", "limit"] as const).map((t) => (
            <button
              key={t}
              onPointerEnter={t === "limit" ? preloadLimitTab : undefined}
              onFocus={t === "limit" ? preloadLimitTab : undefined}
              onTouchStart={t === "limit" ? preloadLimitTab : undefined}
              onClick={() => setTab(t)}
              className={`relative px-5 py-1.5 rounded-full text-sm font-semibold transition-colors ${
                tab === t ? "text-white" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab === t && (
                <motion.span
                  layoutId="swap-tab-pill"
                  className="absolute inset-0 rounded-full bg-gradient-to-r from-wolf-pink to-wolf-gold"
                  transition={{ type: "spring", stiffness: 400, damping: 32 }}
                />
              )}
              <span className="relative flex items-center gap-1.5">
                {t === "swap" ? "Swap" : "Limit"}
                {t === "limit" && limitOrders.openCount > 0 && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/20">
                    {limitOrders.openCount}
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>

        <div className="grid w-full max-w-[1600px] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(340px,420px)] xl:gap-6">
          <section
            className="order-1 min-w-0 rounded-2xl border border-wolf-border/40 bg-wolf-dark/70 p-4 shadow-2xl sm:p-5 lg:order-1"
            aria-label="Price chart"
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex -space-x-2">
                  <img
                    src={chartTokens.to.logo || "/images/wdex-logo.png"}
                    alt=""
                    className="size-9 rounded-full border-2 border-wolf-dark bg-wolf-surface"
                  />
                  <img
                    src={chartTokens.from.logo || "/images/wdex-logo.png"}
                    alt=""
                    className="size-9 rounded-full border-2 border-wolf-dark bg-wolf-surface"
                  />
                </div>
                <div>
                  <h2 className="text-sm font-bold sm:text-base">
                    Price chart · {chartSymbols?.base ?? chartTokens.to.symbol}/
                    {chartSymbols?.quote ?? chartTokens.from.symbol}
                  </h2>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    On-chain terminal chart · candles &amp; volume
                  </p>
                </div>
              </div>
              <span className="hidden items-center gap-1.5 rounded-full border border-wolf-border/30 bg-wolf-surface/70 px-2.5 py-1 text-[10px] text-muted-foreground sm:flex">
                <span
                  className={`size-1.5 rounded-full ${chartLoading ? "animate-pulse bg-wolf-gold" : chartPair ? "bg-wolf-green" : "bg-wolf-red"}`}
                />
                {chartLoading ? "LOOKUP" : chartPair ? "PAIR READY" : "UNAVAILABLE"}
              </span>
            </div>
            {chartLoading ? (
              <div className="flex min-h-[360px] flex-col items-center justify-center rounded-xl border border-wolf-border/20 bg-wolf-surface/30 px-6 text-center">
                <div
                  className="mb-3 size-5 animate-spin rounded-full border-2 border-wolf-border border-t-wolf-pink"
                  aria-hidden="true"
                />
                <p className="text-sm font-semibold">Finding pool and loading price chart…</p>
                <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
                  Checking on-chain pair data. This can take a moment.
                </p>
              </div>
            ) : chartPair ? (
              <TerminalChart
                pairAddress={chartPair}
                baseSymbol={chartSymbols?.base}
                quoteSymbol={chartSymbols?.quote}
                spotPrice={chartSpotPrice}
                defaultInvert={chartInvert}
                height={500}
                compactOnMobile
              />
            ) : (
              <div className="flex min-h-[360px] flex-col items-center justify-center rounded-xl border border-wolf-border/20 bg-wolf-surface/30 px-6 text-center">
                <div
                  className="mb-3 flex size-12 items-center justify-center rounded-2xl border border-wolf-pink/20 bg-wolf-pink/10 text-wolf-pink"
                  aria-hidden="true"
                >
                  ↗
                </div>
                <h3 className="text-sm font-semibold">
                  {chartUnavailable
                    ? "Price data is temporarily unavailable"
                    : "No pool exists for this pair yet"}
                </h3>
                <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
                  {chartUnavailable
                    ? "The on-chain pair lookup did not respond. Retry the chart or choose another token pair."
                    : "Choose a token pair with liquidity to view its terminal chart."}
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {chartUnavailable && (
                    <button
                      type="button"
                      onClick={() => setChartRetry((retry) => retry + 1)}
                      className="rounded-xl border border-wolf-pink/40 px-4 py-2 text-xs font-semibold text-wolf-pink transition-colors hover:bg-wolf-pink/10"
                    >
                      Retry chart
                    </button>
                  )}
                  <Link
                    to="/pools"
                    className="rounded-xl border border-wolf-border/40 px-4 py-2 text-xs font-semibold transition-colors hover:border-wolf-pink/50 hover:text-wolf-pink"
                  >
                    Browse pools
                  </Link>
                </div>
              </div>
            )}
          </section>
          <div className="order-2 min-w-0 md:order-2">
            <div className="mb-2 flex items-center justify-between px-1">
              <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-muted-foreground">
                Trade WDEX
              </h2>
              <span className="text-[10px] text-muted-foreground">LitVM · 4441</span>
            </div>
            <Suspense fallback={<RouteSkeleton variant="panel" />}>
              <div className={tab === "swap" ? "" : "hidden"}>
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.15, ease: "easeOut" }}
                >
                  <SwapCard
                    swap={swap}
                    getAmountsOut={dex.getAmountsOut}
                    getBestRoute={dex.getBestRoute}
                    previewSwap={dex.previewSwap}
                    getTokenBalance={dex.getTokenBalance}
                    loading={dex.loading}
                    txHash={dex.txHash}
                    error={dex.error}
                    isConnected={wallet.isConnected}
                    onConnectClick={openWalletModal}
                    initialFrom={initialFrom}
                    initialTo={initialTo}
                    onTokensChange={onTokensChange}
                  />
                </motion.div>
              </div>
              {tab === "limit" && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.15, ease: "easeOut" }}
                  className="space-y-5"
                >
                  <LimitOrderCard
                    getBestRoute={dex.getBestRoute}
                    getTokenBalance={dex.getTokenBalance}
                    isConnected={wallet.isConnected}
                    account={wallet.address}
                    onConnectClick={openWalletModal}
                    onCreate={limitOrders.create}
                  />

                  {/* Open orders panel */}
                  <div className="moving-border-wrap w-full mx-auto">
                    <div className="moving-border-inner rounded-2xl p-4">
                      <div className="flex items-center justify-between mb-3">
                        <h2 className="text-sm font-bold flex items-center gap-2">
                          Your On-Chain Orders
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-wolf-pink/15 text-wolf-pink">
                            {limitOrders.list.length}
                          </span>
                        </h2>
                        <button
                          onClick={() => limitOrders.refresh()}
                          className="text-[11px] text-muted-foreground hover:text-wolf-gold transition-colors"
                        >
                          🔄 Refresh
                        </button>
                      </div>
                      <OpenOrdersList
                        orders={limitOrders.list}
                        onCancel={limitOrders.cancel}
                        onFill={limitOrders.fill}
                        account={wallet.address}
                      />
                    </div>
                  </div>
                </motion.div>
              )}
            </Suspense>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Link
                to="/liquidity"
                className="flex items-center justify-center rounded-xl border border-wolf-border/40 bg-wolf-surface/60 px-3 py-3 text-xs font-semibold transition-colors hover:border-wolf-pink/40 hover:bg-wolf-surface"
              >
                Add liquidity
              </Link>
              <Link
                to="/pools"
                className="flex items-center justify-center rounded-xl border border-wolf-border/40 bg-wolf-surface/60 px-3 py-3 text-xs font-semibold transition-colors hover:border-wolf-pink/40 hover:bg-wolf-surface"
              >
                Browse pools
              </Link>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
