import { openWalletModal } from "@/lib/openWallet";
/**
 * TokenDetailView — full trading page for a single token:
 * identity + on-chain stats, daily price chart from AMM swap events,
 * an embedded swap widget pre-loaded with this token, and social actions.
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ethers } from "ethers";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { ArrowUp, Copy, Droplets, ExternalLink, RefreshCw, Star, Waves } from "lucide-react";
import {
  CHAIN_CONFIG,
  CONTRACTS,
  getTokenByAddress,
  type TokenInfo,
  NATIVE_TOKEN,
} from "@/config/contracts";
import { ERC20_ABI } from "@/config/abis";
import { getReadProvider } from "@/lib/rpc";
import { getRegistryToken } from "@/hooks/useLaunchpadRegistry";
import { useMarketToken } from "@/hooks/useMarketData";
import { useMarketSocial } from "@/hooks/useMarketSocial";
import { usePairStats } from "@/hooks/usePairStats";
import { useTokenHolders } from "@/hooks/useTokenHolders";
import { useDexContext } from "@/context/DexContext";

import { fmt, fmtUsd, age } from "./market/MarketTokenCard";
import Sparkline from "./market/Sparkline";

import TerminalChart from "./TerminalChart";
import RecentTrades from "./market/RecentTrades";
import TokenPools from "./market/TokenPools";
import TopHolders from "./market/TopHolders";
import SwapCard from "./SwapCard";

interface OnChain {
  name: string;
  symbol: string;
  decimals: number;
  totalSupply: string;
  balance: string | null;
}

export default function TokenDetailView({ address: rawAddress }: { address: string }) {
  let address = rawAddress;
  try {
    address = ethers.utils.getAddress(rawAddress);
  } catch {
    /* keep raw */
  }

  const { wallet, dex, txHistory } = useDexContext();
  const {
    token: market,
    loading: marketLoading,
    refresh,
    nativeUsd,
    snapshotToken,
  } = useMarketToken(address);
  const social = useMarketSocial();
  const stats = usePairStats(market?.pair ?? null);
  const {
    holders,
    loading: holdersLoading,
    error: holdersError,
    refresh: refreshHolders,
  } = useTokenHolders(address);

  const [chain, setChain] = useState<OnChain | null>(null);
  const [error, setError] = useState<string | null>(null);

  const registry = getRegistryToken(address);
  const curated = getTokenByAddress(address);

  // On-chain metadata is the source of truth; registry only fills gaps.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setError(null);
        const provider = getReadProvider();
        const c = new ethers.Contract(address, ERC20_ABI, provider);
        const FAIL = Symbol("fail");
        const safe = <T,>(p: Promise<T>) => p.catch(() => FAIL as unknown as T);
        const [n, s, d, ts, bal] = await Promise.all([
          safe(c.name()),
          safe(c.symbol()),
          safe(c.decimals()),
          safe(c.totalSupply()),
          wallet.address
            ? safe(c.balanceOf(wallet.address))
            : Promise.resolve(ethers.constants.Zero),
        ]);
        if (cancelled) return;
        const decimals =
          d !== (FAIL as unknown) ? Number(d) : (curated?.decimals ?? registry?.decimals ?? 18);
        setChain({
          name:
            n !== (FAIL as unknown)
              ? String(n)
              : (curated?.name ?? registry?.name ?? "Unknown Token"),
          symbol:
            s !== (FAIL as unknown) ? String(s) : (curated?.symbol ?? registry?.symbol ?? "?"),
          decimals,
          totalSupply: ethers.utils.formatUnits(
            ts !== (FAIL as unknown) ? (ts as ethers.BigNumber) : ethers.constants.Zero,
            decimals,
          ),
          balance: wallet.address
            ? ethers.utils.formatUnits(
                bal !== (FAIL as unknown) ? (bal as ethers.BigNumber) : ethers.constants.Zero,
                decimals,
              )
            : null,
        });
      } catch (e) {
        if (!cancelled) setError((e as Error)?.message || "Failed to load token");
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, wallet.address]);

  const logo = curated?.logo || registry?.logo_url || market?.logo || "/images/wdex-logo.png";
  const name = chain?.name ?? market?.name ?? "Loading…";
  const symbol = chain?.symbol ?? market?.symbol ?? "…";
  const decimals = chain?.decimals ?? market?.decimals ?? 18;
  const verified = curated ? true : !!registry?.verified;
  const up = (market?.change ?? 0) >= 0;

  const tokenInfo: TokenInfo = useMemo(
    () => ({
      address,
      symbol,
      name,
      decimals,
      logo,
    }),
    [address, symbol, name, decimals, logo],
  );

  // The SwapCard calls onSwapSuccess for both router and aggregator trades.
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
    if (!hash) throw new Error("Swap completed without a transaction hash");
    return hash;
  };

  const handleSwapSuccess = async (result: {
    hash: string;
    from: TokenInfo;
    to: TokenInfo;
    amountIn: string;
    amountOut: string;
    via: string;
  }) => {
    if (wallet.address) {
      txHistory.add({
        hash: result.hash,
        kind: "swap",
        summary: `${parseFloat(result.amountIn).toFixed(4)} ${result.from.symbol} → ${parseFloat(result.amountOut).toFixed(4)} ${result.to.symbol} · ${result.via}`,
        account: wallet.address,
        status: "success",
        chainId: wallet.chainId,
      });
    }
    await Promise.all([snapshotToken(result.from.address), snapshotToken(result.to.address)]);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      toast.success("Address copied");
    } catch {
      toast.error("Could not copy the token address");
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 pt-6 pb-24">
      <div className="mb-4 flex items-center gap-3 text-xs">
        <Link
          to="/launchpad"
          className="text-muted-foreground hover:text-wolf-pink transition-colors"
        >
          Launchpad
        </Link>
      </div>

      {error && <div className="text-center text-wolf-red py-6">{error}</div>}

      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 280, damping: 28 }}
        className="wolf-card rounded-3xl p-5 sm:p-7 mb-5 relative overflow-hidden"
      >
        <div className="absolute -top-24 -right-16 w-72 h-72 rounded-full bg-wolf-pink/10 blur-3xl pointer-events-none" />
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 relative">
          <motion.img
            src={logo}
            alt={`${symbol} logo`}
            whileHover={{ rotateY: 18, scale: 1.05 }}
            transition={{ type: "spring", stiffness: 260, damping: 18 }}
            className="w-20 h-20 rounded-2xl object-cover ring-2 ring-wolf-pink/40 bg-wolf-surface shrink-0"
            style={{ transformStyle: "preserve-3d" }}
            onError={(e) => {
              (e.target as HTMLImageElement).src = "/images/wdex-logo.png";
            }}
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-3xl font-black wolf-gradient-text truncate">{name}</h1>
              {verified && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-wolf-gold/15 text-wolf-gold font-bold">
                  VERIFIED
                </span>
              )}
              {curated && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-wolf-pink/15 text-wolf-pink font-bold">
                  OFFICIAL
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 mt-1 text-sm text-muted-foreground flex-wrap">
              <span className="font-mono font-bold text-foreground">{symbol}</span>
              <span>·</span>
              <span>{decimals} decimals</span>
              <span>·</span>
              <span>listed {age(market?.createdAt ?? null)}</span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={copy}
                aria-label="Copy token address"
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-wolf-border/40 bg-wolf-surface px-3 py-1.5 font-mono text-xs transition-colors hover:bg-wolf-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wolf-pink"
              >
                {address.slice(0, 10)}…{address.slice(-6)}
                <Copy className="size-3.5" aria-hidden="true" />
              </button>
              <a
                href={`${CHAIN_CONFIG.blockExplorer}/address/${address}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-wolf-border/40 bg-wolf-surface px-3 py-1.5 text-xs transition-colors hover:bg-wolf-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wolf-pink"
              >
                <ExternalLink className="size-3.5" aria-hidden="true" /> Explorer
              </a>
              <button
                type="button"
                onClick={() => social.vote(address)}
                aria-label={`Upvote ${symbol}`}
                aria-pressed={social.hasVoted(address)}
                className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wolf-pink ${
                  social.hasVoted(address)
                    ? "bg-wolf-pink/15 border-wolf-pink/50 text-wolf-pink"
                    : "bg-wolf-surface border-wolf-border/40 hover:bg-wolf-surface-hover"
                }`}
              >
                <ArrowUp className="size-3.5" aria-hidden="true" /> Upvote{" "}
                {social.voteCount(address)}
              </button>
              <button
                type="button"
                onClick={() => social.toggleWatch(address)}
                aria-pressed={social.isWatched(address)}
                className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wolf-pink ${
                  social.isWatched(address)
                    ? "bg-wolf-gold/15 border-wolf-gold/50 text-wolf-gold"
                    : "bg-wolf-surface border-wolf-border/40 hover:bg-wolf-surface-hover"
                }`}
              >
                <Star
                  className={`size-3.5 ${social.isWatched(address) ? "fill-current" : ""}`}
                  aria-hidden="true"
                />
                {social.isWatched(address) ? "Watching" : "Watchlist"}
              </button>
              <button
                type="button"
                onClick={() => refresh()}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-wolf-border/40 bg-wolf-surface px-3 py-1.5 text-xs transition-colors hover:bg-wolf-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wolf-pink"
              >
                <RefreshCw className="size-3.5" aria-hidden="true" /> Refresh
              </button>
            </div>
          </div>

          {/* Price block */}
          <div className="w-full text-left sm:w-auto sm:text-right shrink-0">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">Price</div>
            <div className="text-2xl font-black font-mono">
              {market && market.priceUsd > 0 ? fmtUsd(market.priceUsd) : "—"}
              <span className="ml-1 text-xs text-muted-foreground">USD</span>
            </div>
            <div className="text-xs font-mono text-muted-foreground">
              {market && market.price > 0
                ? `${fmt(market.price, 8)} ${CHAIN_CONFIG.symbol}`
                : "no pool price yet"}
            </div>
            <div className={`text-xs font-semibold ${up ? "text-wolf-green" : "text-wolf-red"}`}>
              {market && market.history.length > 1
                ? `${up ? "▲" : "▼"} ${Math.abs(market.change).toFixed(2)}%`
                : "no trend yet"}
            </div>
            <Sparkline
              data={market?.history ?? []}
              positive={up}
              width={120}
              height={36}
              className="text-muted-foreground ml-auto"
            />
          </div>
        </div>
      </motion.div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
        <Stat
          label="Liquidity"
          value={
            market && market.liquidity > 0
              ? `${fmt(market.liquidity, 2)} ${CHAIN_CONFIG.symbol}`
              : "No pool yet"
          }
          sub={market && market.liquidityUsd > 0 ? fmtUsd(market.liquidityUsd) : undefined}
        />
        <Stat
          label="24h volume"
          value={
            stats.volume > 0
              ? `${fmt(stats.volume, 3)} ${CHAIN_CONFIG.symbol}`
              : stats.loading
                ? "…"
                : "—"
          }
          sub={stats.volume > 0 && nativeUsd > 0 ? fmtUsd(stats.volume * nativeUsd) : undefined}
        />
        <Stat
          label="24h high"
          value={stats.high > 0 ? fmt(stats.high, 8) : "—"}
          sub={stats.high > 0 && nativeUsd > 0 ? fmtUsd(stats.high * nativeUsd) : undefined}
        />
        <Stat
          label="24h low"
          value={stats.low > 0 ? fmt(stats.low, 8) : "—"}
          sub={stats.low > 0 && nativeUsd > 0 ? fmtUsd(stats.low * nativeUsd) : undefined}
        />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <Stat
          label="Total supply"
          value={chain ? fmt(parseFloat(chain.totalSupply), 0) : marketLoading ? "…" : "—"}
          sub={
            chain && market && market.priceUsd > 0
              ? `mkt cap ${fmtUsd(parseFloat(chain.totalSupply) * market.priceUsd)}`
              : undefined
          }
        />
        <Stat
          label="Top holders indexed"
          value={holders.length > 0 ? fmt(holders.length, 0) : holdersLoading ? "…" : "—"}
        />
        <Stat
          label="Your balance"
          value={
            chain?.balance ? `${fmt(parseFloat(chain.balance), 4)} ${symbol}` : "— connect wallet"
          }
          sub={
            chain?.balance && market && market.priceUsd > 0
              ? fmtUsd(parseFloat(chain.balance) * market.priceUsd)
              : undefined
          }
        />
        <Stat
          label="Creator"
          value={
            market?.creator
              ? `${market.creator.slice(0, 6)}…${market.creator.slice(-4)}`
              : "Unknown"
          }
          mono
        />
      </div>

      {/* Chart + swap */}
      <div className="grid min-w-0 lg:grid-cols-3 gap-4 sm:gap-5 items-start">
        <div className="order-2 min-w-0 lg:order-1 lg:col-span-2 wolf-card rounded-3xl p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold">
              Price chart · {symbol}/{CHAIN_CONFIG.symbol}
            </h2>
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="size-2 rounded-full bg-emerald-400" aria-hidden="true" />
              Candlestick · live
            </span>
          </div>
          {market?.pair ? (
            <TerminalChart
              pairAddress={market.pair}
              baseSymbol={symbol}
              quoteSymbol={CHAIN_CONFIG.symbol}
              defaultInterval={60}
              height={380}
              compactOnMobile
            />
          ) : (
            <div className="text-center py-16 text-muted-foreground text-sm">
              {marketLoading ? (
                "Loading pool data…"
              ) : (
                <>
                  <Waves className="mx-auto mb-2 size-8 text-muted-foreground" aria-hidden="true" />
                  <p className="font-semibold">
                    No {symbol}/{CHAIN_CONFIG.symbol} pool yet
                  </p>
                  <p className="text-xs mt-1">
                    Add liquidity to start price discovery for this token.
                  </p>
                  <Link
                    to="/liquidity"
                    search={{ token: address }}
                    className="mt-3 inline-flex min-h-10 items-center justify-center rounded-xl bg-gradient-to-r from-wolf-pink to-wolf-gold px-4 py-2 text-sm font-bold text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wolf-pink focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    Add liquidity
                  </Link>
                </>
              )}
            </div>
          )}
        </div>

        <div className="order-1 min-w-0 space-y-3 lg:order-2">
          <div className="text-xs font-bold text-muted-foreground uppercase tracking-wider px-1">
            Trade {symbol}
          </div>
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
            initialFrom={NATIVE_TOKEN}
            initialTo={tokenInfo}
            onSwapSuccess={handleSwapSuccess}
          />
          <div className="grid grid-cols-2 gap-2">
            <Link
              to="/liquidity"
              search={{ token: address }}
              className="wolf-pool-card flex min-h-11 items-center justify-center gap-2 rounded-2xl p-3 text-center text-sm font-semibold transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wolf-pink"
            >
              <Droplets className="size-4" aria-hidden="true" /> Add liquidity
            </Link>
            <Link
              to="/pools"
              className="wolf-pool-card flex min-h-11 items-center justify-center gap-2 rounded-2xl p-3 text-center text-sm font-semibold transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wolf-pink"
            >
              <Waves className="size-4" aria-hidden="true" /> Browse pools
            </Link>
          </div>
        </div>
      </div>

      {/* Trades, pools, and cached holder snapshot */}
      <div className="mt-5 grid min-w-0 lg:grid-cols-3 gap-4 sm:gap-5 items-start">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <RecentTrades
            pair={market?.pair ?? null}
            tokenAddress={address}
            symbol={symbol}
            decimals={decimals}
          />
          <TopHolders
            holders={holders}
            loading={holdersLoading}
            error={holdersError}
            symbol={symbol}
            decimals={decimals}
            onRefresh={refreshHolders}
          />
        </div>
        <TokenPools
          tokenAddress={address}
          symbol={symbol}
          decimals={decimals}
          knownPair={market?.pair ?? null}
        />
      </div>

      <div className="mt-6 text-[11px] text-center text-muted-foreground">
        Network: {CHAIN_CONFIG.chainName} (Chain ID {CHAIN_CONFIG.chainId}) · Router{" "}
        {CONTRACTS.ROUTER.slice(0, 8)}…
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  sub,
  mono,
}: {
  label: string;
  value: string;
  sub?: string;
  mono?: boolean;
}) {
  return (
    <div className="wolf-card rounded-2xl p-4">
      <div className="mb-1 text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`text-lg font-bold truncate ${mono ? "font-mono" : ""}`}>{value}</div>
      {sub && <div className="truncate text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}
