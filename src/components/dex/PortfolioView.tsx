import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { ethers } from "ethers";
import { TOKENS, CHAIN_CONFIG, getTokenByAddress, type TokenInfo } from "@/config/contracts";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import { Link } from "@tanstack/react-router";
import { Wallet, RefreshCw, Copy, Gift, Download, Send, Coins, Sprout, Waves } from "lucide-react";
import { useDexContext } from "@/context/DexContext";
import BorderBeam from "./ui/BorderBeam";
import NumberTicker from "./ui/NumberTicker";
import SendTokenModal from "./SendTokenModal";
import { WolfSkeleton, WolfSkeletonOrb, WolfSkeletonCard } from "./ui/WolfSkeleton";
import { usePortfolioPnL } from "@/hooks/usePortfolioPnL";
import { useMarketData } from "@/hooks/useMarketData";
import TxHistoryPopover from "./TxHistoryPopover";

interface TokenBalance {
  token: TokenInfo;
  balance: string;
  value: number;
}

interface LPPosition {
  pairAddress: string;
  symbol0: string;
  symbol1: string;
  logo0: string;
  logo1: string;
  lpBalance: string;
  share: number;
}

const COLORS = ["#ef3038", "#ff6b35", "#ff9a3d", "#b8212a", "#f04438"];

function safeProfileUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

export default function PortfolioView({
  address,
  isConnected,
}: {
  address: string | null;
  isConnected: boolean;
  getTokenBalance: (addr: string) => Promise<string>;
}) {
  const { wallet, dex, farming, setShowAgent, setShowWalletModal, getCachedPairsWithInfo } =
    useDexContext();
  const { tokens: marketTokens, nativeUsd } = useMarketData();
  const marketPricesRef = useRef(
    new Map(marketTokens.map((token) => [token.address.toLowerCase(), token.priceUsd])),
  );
  marketPricesRef.current = new Map(
    marketTokens.map((token) => [token.address.toLowerCase(), token.priceUsd]),
  );
  const nativeUsdRef = useRef(nativeUsd);
  nativeUsdRef.current = nativeUsd;
  const [balances, setBalances] = useState<TokenBalance[]>([]);
  const [lpPositions, setLpPositions] = useState<LPPosition[]>([]);
  const [loading, setLoading] = useState(false);
  const [totalValue, setTotalValue] = useState(0);
  const [harvestBusy, setHarvestBusy] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [sendInitToken, setSendInitToken] = useState<TokenInfo | undefined>(undefined);
  const [profileEditing, setProfileEditing] = useState(false);
  const [profile, setProfile] = useState({
    name: "",
    bio: "",
    avatar: "",
    banner: "",
    x: "",
    discord: "",
    website: "",
  });

  useEffect(() => {
    if (!address) return;
    try {
      const saved = window.localStorage.getItem(`wolfdex.profile.${address.toLowerCase()}`);
      setProfile(
        saved
          ? {
              name: "",
              bio: "",
              avatar: "",
              banner: "",
              x: "",
              discord: "",
              website: "",
              ...JSON.parse(saved),
            }
          : { name: "", bio: "", avatar: "", banner: "", x: "", discord: "", website: "" },
      );
    } catch {
      setProfile({ name: "", bio: "", avatar: "", banner: "", x: "", discord: "", website: "" });
    }
    // Load only when the connected wallet changes.
  }, [address]);

  const saveProfile = () => {
    if (!address) return;
    try {
      window.localStorage.setItem(
        `wolfdex.profile.${address.toLowerCase()}`,
        JSON.stringify(profile),
      );
      setProfileEditing(false);
      toast.success("Profile saved on this device");
    } catch {
      toast.error("Could not save profile on this device.");
    }
  };

  // Aggregate farm data
  const userFarmStakes = useMemo(
    () =>
      farming.pools
        .map((p) => ({ pool: p, info: farming.userInfos[p.pid] }))
        .filter((x) => x.info && parseFloat(x.info.amount) > 0),
    [farming.pools, farming.userInfos],
  );

  const totalPendingByToken = useMemo(() => {
    const map: Record<string, { symbol: string; logo: string; total: number }> = {};
    for (const p of farming.pools) {
      const u = farming.userInfos[p.pid];
      if (!u) continue;
      const v = parseFloat(u.pending);
      if (!isFinite(v) || v <= 0) continue;
      const key = p.rewardToken.toLowerCase();
      if (!map[key]) map[key] = { symbol: p.rewardSymbol, logo: p.rewardLogo, total: 0 };
      map[key].total += v;
    }
    return Object.values(map);
  }, [farming.pools, farming.userInfos]);

  const harvestAll = useCallback(async () => {
    const harvestable = farming.pools.filter((p) => {
      const u = farming.userInfos[p.pid];
      return u && ethers.BigNumber.from(u.pendingRaw).gt(0);
    });
    if (harvestable.length === 0) {
      toast.info("Nothing to harvest");
      return;
    }
    setHarvestBusy(true);
    let ok = 0;
    let fail = 0;
    for (const pool of harvestable) {
      try {
        await farming.harvest(pool);
        ok++;
      } catch {
        fail++;
      }
    }
    setHarvestBusy(false);
    if (ok)
      toast.success(`Harvested ${ok} pool${ok > 1 ? "s" : ""}${fail ? `, ${fail} failed` : ""}`);
    else if (fail) toast.error(`All ${fail} harvest(s) failed`);
  }, [farming]);

  const loadPortfolio = useCallback(async () => {
    if (!isConnected || !address) return;
    setLoading(true);
    try {
      // 1) Batched balances via Multicall (single RPC) — order preserved
      const addrs = TOKENS.map((t) => t.address);
      const balsRaw = await dex.getMultipleBalances(addrs);
      const bals: TokenBalance[] = [];
      TOKENS.forEach((token, i) => {
        const bal = balsRaw[i] || "0";
        const b = parseFloat(bal);
        // Show every non-zero balance, no matter how small
        if (b > 0) {
          const priceUsd = token.isNative
            ? nativeUsdRef.current
            : (marketPricesRef.current.get(token.address.toLowerCase()) ?? 0);
          bals.push({ token, balance: bal, value: priceUsd > 0 ? b * priceUsd : 0 });
        }
      });
      setBalances(bals);
      setTotalValue(bals.reduce((sum, balance) => sum + balance.value, 0));

      // 2) LP positions — reuse cached pair list (no extra factory probing)
      try {
        const cache = await getCachedPairsWithInfo();
        const pairAddrs = cache.pairs.slice(0, 30);
        const lpBals = await dex.getMultipleBalances(pairAddrs);
        const lps: LPPosition[] = [];
        pairAddrs.forEach((pairAddr, i) => {
          const lpBal = lpBals[i] || "0";
          const b = parseFloat(lpBal);
          if (b > 0) {
            const info = cache.infos[pairAddr];
            const tok0 = info ? getTokenByAddress(info.token0) : undefined;
            const tok1 = info ? getTokenByAddress(info.token1) : undefined;
            const totalSup = info ? parseFloat(info.totalSupply) : 0;
            lps.push({
              pairAddress: pairAddr,
              symbol0: tok0?.symbol || (info?.token0.slice(0, 6) ?? "?"),
              symbol1: tok1?.symbol || (info?.token1.slice(0, 6) ?? "?"),
              logo0: tok0?.logo || "/images/wdex-logo.png",
              logo1: tok1?.logo || "/images/wdex-logo.png",
              lpBalance: lpBal,
              share: totalSup > 0 ? (b / totalSup) * 100 : 0,
            });
          }
        });
        setLpPositions(lps);
      } catch {
        // Keep the token portfolio usable if the optional LP scan fails.
      }
    } catch (e) {
      console.error("[Portfolio] load failed", e);
    } finally {
      setLoading(false);
    }
  }, [isConnected, address, dex, getCachedPairsWithInfo]);

  useEffect(() => {
    loadPortfolio();
  }, [loadPortfolio]);

  // ===== Disable auto-refresh while on Portfolio =====
  // User explicitly asked: portfolio should be manual-refresh only.
  // We pause the global farming polling on mount and resume on unmount.
  useEffect(() => {
    const resume = farming.pausePolling();
    return () => {
      resume();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pnl = usePortfolioPnL(address);

  const tokenPieData = balances.map((b) => ({ name: b.token.symbol, value: b.value }));
  const shortAddr = address ? `${address.slice(0, 8)}...${address.slice(-6)}` : "";

  const exportPortfolio = () => {
    const rows = [
      ["Asset", "Balance", "Estimated USD value"],
      ...balances.map(({ token, balance, value }) => [token.symbol, balance, value.toFixed(4)]),
    ];
    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","))
      .join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `wolfdex-portfolio-${address?.slice(2, 8) ?? "wallet"}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success("Portfolio CSV exported");
  };

  if (!isConnected) {
    return (
      <main className="mx-auto w-full max-w-6xl px-4 pb-16">
        <div className="flex flex-col gap-2 border-b border-wolf-border/40 pb-7">
          <p className="text-sm font-semibold text-wolf-pink">YOUR WALLET</p>
          <h1 className="text-3xl font-bold sm:text-4xl">Portfolio</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Your tokens, liquidity positions, and farming rewards, all in one place.
          </p>
        </div>
        <section className="mx-auto my-12 flex max-w-xl flex-col items-center gap-4 rounded-3xl border border-wolf-border/40 bg-wolf-surface/50 px-6 py-12 text-center sm:my-20">
          <div className="flex size-16 items-center justify-center rounded-2xl border border-wolf-border/40 bg-wolf-dark text-wolf-pink">
            <Wallet className="size-7" aria-hidden="true" />
          </div>
          <h2 className="text-xl font-bold">Connect your wallet</h2>
          <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
            Connect a wallet to see your assets and positions on {CHAIN_CONFIG.chainName}.
          </p>
          <button
            type="button"
            onClick={() => setShowWalletModal(true)}
            className="wolf-btn-primary rounded-xl px-6 py-3 text-sm font-semibold"
          >
            Connect wallet
          </button>
        </section>
      </main>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="w-full max-w-6xl mx-auto"
    >
      <header className="mb-6 flex flex-col items-center gap-4 text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-wolf-pink/30 bg-wolf-pink/5 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-wolf-pink">
          <span className="size-1.5 rounded-full bg-wolf-pink" /> On-chain portfolio
        </div>
        <div className="flex flex-col items-center gap-2">
          <h1 className="text-balance text-3xl font-black wolf-gradient-text sm:text-4xl">
            Your Portfolio
          </h1>
          <button
            type="button"
            onClick={() => navigator.clipboard.writeText(address || "")}
            className="inline-flex items-center gap-2 text-xs text-muted-foreground transition-colors hover:text-foreground"
            aria-label={`Copy wallet address ${shortAddr}`}
          >
            {shortAddr}
            <Copy className="size-3.5" aria-hidden="true" />
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSendInitToken(undefined);
              setSendOpen(true);
            }}
            className="wolf-btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold"
          >
            <Send className="size-3.5" aria-hidden="true" /> Send token
          </button>
          <button
            type="button"
            onClick={exportPortfolio}
            disabled={balances.length === 0}
            className="inline-flex items-center gap-2 rounded-lg border border-wolf-border/50 bg-wolf-surface/60 px-4 py-2 text-xs font-semibold transition-colors hover:border-wolf-pink/50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="size-3.5" aria-hidden="true" /> Export CSV
          </button>
          <div id="activity">
            <TxHistoryPopover />
          </div>
        </div>
      </header>

      <nav
        aria-label="Portfolio sections"
        className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-wolf-border/40 bg-wolf-surface/60 p-1 sm:grid-cols-4"
      >
        {[
          { id: "profile", label: "Overview", icon: Wallet },
          { id: "assets", label: "Assets", icon: Coins },
          { id: "liquidity", label: "LP Positions", icon: Waves },
          { id: "farming", label: "Farming", icon: Sprout },
        ].map(({ id, label, icon: Icon }) => (
          <a
            key={id}
            href={`#${id}`}
            className="flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-wolf-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wolf-pink"
          >
            <Icon className="size-3.5" aria-hidden="true" /> {label}
          </a>
        ))}
      </nav>

      <section
        id="profile"
        aria-label="Wallet profile"
        className="wolf-card mb-6 overflow-hidden rounded-xl scroll-mt-24"
      >
        <div className="flex flex-wrap items-center gap-4 bg-wolf-surface/50 p-5 sm:p-6">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl border border-wolf-border/40 bg-wolf-dark text-wolf-pink">
              <Wallet className="size-6" aria-hidden="true" />
            </div>
            <div className="min-w-0 pb-1">
              <h2 className="truncate text-xl font-bold">{profile.name || shortAddr}</h2>
              <p className="truncate text-sm text-muted-foreground">
                {profile.bio || "Wallet profile · visible on this device"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setProfileEditing((editing) => !editing)}
            className="ml-auto rounded-lg border border-wolf-border/50 bg-wolf-dark/70 px-3 py-2 text-sm font-medium hover:border-wolf-pink/60"
            aria-expanded={profileEditing}
            aria-controls="profile-editor"
          >
            {profileEditing ? "Close editor" : "Edit profile"}
          </button>
        </div>
        <div className="flex flex-wrap gap-3 border-t border-wolf-border/20 px-5 py-3 text-sm">
          {safeProfileUrl(profile.x) && (
            <a
              href={safeProfileUrl(profile.x)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-wolf-pink hover:underline"
            >
              X profile
            </a>
          )}
          {safeProfileUrl(profile.discord) && (
            <a
              href={safeProfileUrl(profile.discord)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-wolf-pink hover:underline"
            >
              Discord
            </a>
          )}
          {safeProfileUrl(profile.website) && (
            <a
              href={safeProfileUrl(profile.website)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-wolf-pink hover:underline"
            >
              Website
            </a>
          )}
          {!safeProfileUrl(profile.x) &&
            !safeProfileUrl(profile.discord) &&
            !safeProfileUrl(profile.website) && (
              <span className="text-muted-foreground">Add your social links</span>
            )}
        </div>
        {profileEditing && (
          <form
            id="profile-editor"
            className="grid grid-cols-1 gap-4 border-t border-wolf-border/20 p-5 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              saveProfile();
            }}
          >
            <label className="flex flex-col gap-1 text-sm">
              Display name
              <input
                value={profile.name}
                maxLength={40}
                onChange={(event) =>
                  setProfile((current) => ({ ...current, name: event.target.value }))
                }
                className="rounded-lg border border-wolf-border/50 bg-wolf-dark px-3 py-2 text-foreground"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Bio
              <input
                value={profile.bio}
                maxLength={120}
                onChange={(event) =>
                  setProfile((current) => ({ ...current, bio: event.target.value }))
                }
                className="rounded-lg border border-wolf-border/50 bg-wolf-dark px-3 py-2 text-foreground"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              X profile URL
              <input
                type="url"
                value={profile.x}
                onChange={(event) =>
                  setProfile((current) => ({ ...current, x: event.target.value }))
                }
                placeholder="https://x.com/yourname"
                className="rounded-lg border border-wolf-border/50 bg-wolf-dark px-3 py-2 text-foreground"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Discord invite/profile URL
              <input
                type="url"
                value={profile.discord}
                onChange={(event) =>
                  setProfile((current) => ({ ...current, discord: event.target.value }))
                }
                placeholder="https://discord.com/..."
                className="rounded-lg border border-wolf-border/50 bg-wolf-dark px-3 py-2 text-foreground"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm sm:col-span-2">
              Website URL
              <input
                type="url"
                value={profile.website}
                onChange={(event) =>
                  setProfile((current) => ({ ...current, website: event.target.value }))
                }
                placeholder="https://example.com"
                className="rounded-lg border border-wolf-border/50 bg-wolf-dark px-3 py-2 text-foreground"
              />
            </label>
            <div className="flex items-center justify-between gap-3 sm:col-span-2">
              <p className="text-xs text-muted-foreground">
                Profile details are stored only in this browser for the connected wallet.
              </p>
              <button
                type="submit"
                className="wolf-btn-primary rounded-lg px-4 py-2 text-sm font-semibold"
              >
                Save profile
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Pending rewards (real, aggregated from all farms) */}
      <div className="wolf-card rounded-xl p-4 mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <Gift className="size-5 text-wolf-pink" aria-hidden="true" />
          <div>
            <div className="text-xs text-muted-foreground">Total Pending Rewards</div>
            {totalPendingByToken.length === 0 ? (
              <div className="font-bold text-sm text-muted-foreground">No pending rewards</div>
            ) : (
              <div className="flex flex-wrap gap-2 mt-1">
                {totalPendingByToken.map((t) => (
                  <span
                    key={t.symbol}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-wolf-surface/60 border border-wolf-border/30 text-xs font-bold"
                  >
                    <img
                      src={t.logo}
                      alt=""
                      className="w-4 h-4 rounded-full"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = "/images/wdex-logo.png";
                      }}
                    />
                    {t.total.toLocaleString(undefined, { maximumFractionDigits: 6 })} {t.symbol}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
        <button
          disabled={harvestBusy || totalPendingByToken.length === 0}
          onClick={harvestAll}
          className="wolf-btn-primary px-4 py-2 rounded-lg text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {harvestBusy ? "Harvesting…" : "Harvest all"}
        </button>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <BorderBeam className="col-span-2 lg:col-span-1" rounded="rounded-xl">
          <div className="wolf-stat-card rounded-xl p-4">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Token value · USD
            </div>
            <div className="text-2xl font-black mt-1">
              <NumberTicker value={totalValue} prefix="$" decimals={4} />
            </div>
            <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground">
              <span>{shortAddr}</span>
              <button
                onClick={() => navigator.clipboard.writeText(address || "")}
                className="hover:text-foreground"
                aria-label="Copy wallet address"
              >
                <Copy className="size-4" aria-hidden="true" />
              </button>
            </div>
            <button onClick={loadPortfolio} className="text-xs text-wolf-pink hover:underline mt-1">
              Refresh balances
            </button>
          </div>
        </BorderBeam>
        {[
          { icon: "🪙", label: "Tokens", num: balances.length, isNum: true },
          {
            label: "Recorded swaps",
            num: pnl.tradeCount,
            isNum: true,
            signed: false,
          },
          {
            icon: "🌾",
            label: "Farming",
            num: 0,
            value: `${userFarmStakes.length} active position${userFarmStakes.length === 1 ? "" : "s"}`,
          },
        ].map((s) => (
          <BorderBeam key={s.label} rounded="rounded-xl">
            <div className="wolf-stat-card rounded-xl p-4">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                {s.label}
              </div>
              <div
                className={`text-lg font-bold mt-0.5 ${s.signed ? (s.num > 0 ? "text-wolf-green" : s.num < 0 ? "text-destructive" : "") : ""}`}
              >
                {s.isNum ? (
                  <NumberTicker
                    value={s.num}
                    prefix={s.signed && s.num > 0 ? "+" : ""}
                    decimals={s.signed ? 4 : 0}
                  />
                ) : (
                  s.value
                )}
              </div>
            </div>
          </BorderBeam>
        ))}
      </div>

      {/* Asset breakdown */}
      <div className="mb-6">
        <h3 className="text-xs uppercase tracking-wider text-muted-foreground mb-2">
          Asset Breakdown
        </h3>
        <div className="flex gap-3 text-xs flex-wrap">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full" style={{ background: "#e040a0" }} /> Tokens{" "}
            {balances.length}
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full" style={{ background: "#f0b429" }} /> Liquidity
            positions {lpPositions.length}
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full" style={{ background: "#8b5cf6" }} /> Farming
            positions {userFarmStakes.length}
          </span>
        </div>
      </div>

      {loading ? (
        <div className="flex flex-col items-center gap-6 py-16">
          <WolfSkeletonOrb />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 w-full">
            <WolfSkeleton className="h-44 w-full" />
            <WolfSkeleton className="h-44 w-full" />
            <WolfSkeleton className="h-44 w-full" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 w-full">
            <WolfSkeletonCard className="wolf-card rounded-xl" />
            <WolfSkeletonCard className="wolf-card rounded-xl" />
          </div>
        </div>
      ) : (
        <>
          {/* Portfolio overview */}
          <div className="grid grid-cols-1 gap-4 mb-6 lg:grid-cols-2">
            <div className="wolf-card rounded-xl p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold">Top holdings</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Highest estimated token values
                  </p>
                </div>
                <span className="rounded-md border border-wolf-border/40 px-2 py-1 text-[10px] text-muted-foreground">
                  {balances.length} assets
                </span>
              </div>
              {balances.length ? (
                <div className="flex flex-col">
                  {[...balances]
                    .sort((a, b) => b.value - a.value)
                    .slice(0, 4)
                    .map(({ token, balance, value }) => (
                      <div
                        key={token.address}
                        className="flex items-center justify-between gap-3 border-b border-wolf-border/20 py-2.5 last:border-0"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <img
                            src={token.logo}
                            alt=""
                            className="size-8 rounded-full"
                            onError={(event) => {
                              (event.target as HTMLImageElement).src = "/images/wdex-logo.png";
                            }}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold">{token.symbol}</p>
                            <p className="text-[10px] text-muted-foreground">
                              {parseFloat(balance).toLocaleString(undefined, {
                                maximumFractionDigits: 4,
                              })}
                            </p>
                          </div>
                        </div>
                        <p className="shrink-0 text-xs font-semibold">
                          {value > 0 ? `$${value.toFixed(2)}` : "—"}
                        </p>
                      </div>
                    ))}
                </div>
              ) : (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No token balances found.
                </p>
              )}
              <p className="mt-2 text-[10px] text-muted-foreground">
                {pnl.tradeCount} recorded swaps · historical PnL unavailable
              </p>
            </div>
            <div className="wolf-card rounded-xl p-4">
              <h3 className="font-bold text-sm mb-3">Token allocation</h3>
              {tokenPieData.length > 0 ? (
                <ResponsiveContainer width="100%" height={180}>
                  <PieChart>
                    <Pie
                      data={tokenPieData}
                      dataKey="value"
                      cx="50%"
                      cy="50%"
                      innerRadius={40}
                      outerRadius={70}
                      paddingAngle={2}
                    >
                      {tokenPieData.map((_, i) => (
                        <Cell key={i} fill={COLORS[i % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        background: "#1a1a2e",
                        border: "1px solid #333",
                        borderRadius: 8,
                        fontSize: 11,
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <p className="text-center text-muted-foreground py-10 text-sm">No tokens</p>
              )}
              <div className="flex flex-wrap gap-2 mt-2">
                {tokenPieData.slice(0, 5).map((d, i) => (
                  <span key={d.name} className="flex items-center gap-1 text-[10px]">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ background: COLORS[i % COLORS.length] }}
                    />{" "}
                    {d.name}
                  </span>
                ))}
              </div>
            </div>
            <div id="liquidity" className="wolf-card scroll-mt-24 rounded-xl p-4 lg:col-span-2">
              <h3 className="mb-1 text-sm font-bold">Liquidity positions</h3>
              <p className="text-xs text-muted-foreground">
                Wallet-held LP tokens · first 30 pools scanned
              </p>
              {lpPositions.length > 0 ? (
                <div className="mt-4 flex flex-col gap-3">
                  {lpPositions.map((lp) => (
                    <div
                      key={lp.pairAddress}
                      className="flex items-center justify-between gap-3 border-b border-wolf-border/20 pb-3 text-sm last:border-0"
                    >
                      <span className="font-semibold">
                        {lp.symbol0} / {lp.symbol1}
                      </span>
                      <span className="text-right text-muted-foreground">
                        {parseFloat(lp.lpBalance).toLocaleString(undefined, {
                          maximumFractionDigits: 6,
                        })}{" "}
                        LP
                        <br />
                        <span className="text-xs">{lp.share.toFixed(4)}% pool share</span>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  No LP positions found.
                </p>
              )}
            </div>
          </div>

          {/* Token balances & Quick actions */}
          <div id="assets" className="grid grid-cols-1 lg:grid-cols-3 gap-4 scroll-mt-24">
            <div className="wolf-card rounded-xl p-4 lg:col-span-2">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-bold text-sm">Token Balances</h3>
                <button
                  onClick={loadPortfolio}
                  className="text-muted-foreground hover:text-foreground"
                  aria-label="Refresh token balances"
                >
                  <RefreshCw className="size-4" aria-hidden="true" />
                </button>
              </div>
              <div className="space-y-1">
                {balances.length > 0 ? (
                  balances.map((b) => (
                    <div
                      key={b.token.address}
                      className="flex items-center justify-between py-3 px-3 rounded-lg hover:bg-wolf-surface/50 transition-all border-b border-wolf-border/10 last:border-0 group"
                    >
                      <div className="flex items-center gap-3">
                        <img
                          src={b.token.logo}
                          alt=""
                          className="w-8 h-8 rounded-full"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = "/images/wdex-logo.png";
                          }}
                        />
                        <div>
                          <div className="font-medium text-sm">{b.token.symbol}</div>
                          <div className="text-[10px] text-muted-foreground">{b.token.name}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <div className="font-bold text-sm">
                            {parseFloat(b.balance).toFixed(4)}
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            {b.value > 0 ? `$${b.value.toFixed(4)}` : "USD price unavailable"}
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            setSendInitToken(b.token);
                            setSendOpen(true);
                          }}
                          className="opacity-60 group-hover:opacity-100 px-2 py-1 rounded-md text-[10px] font-bold bg-wolf-pink/10 text-wolf-pink border border-wolf-pink/30 hover:bg-wolf-pink/20 transition-all"
                          title={`Send ${b.token.symbol}`}
                        >
                          📤 Send
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-center text-muted-foreground py-8 text-sm">No tokens found</p>
                )}
              </div>
            </div>
            <div className="space-y-4">
              <div className="wolf-card rounded-xl p-5">
                <h3 className="font-bold text-sm">Wallet overview</h3>
                <div className="mt-4 flex items-center gap-3">
                  <div className="flex size-11 items-center justify-center rounded-xl bg-wolf-surface text-wolf-pink">
                    <Wallet className="size-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{shortAddr}</p>
                    <p className="text-xs text-muted-foreground">{CHAIN_CONFIG.chainName}</p>
                  </div>
                </div>
                <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
                  Balances are refreshed manually. Token values exclude liquidity and farming
                  positions.
                </p>
              </div>
              <div className="wolf-card rounded-xl p-4">
                <h3 className="font-bold text-sm mb-3">Quick actions</h3>
                <div className="space-y-2">
                  <button
                    onClick={() => {
                      setSendInitToken(undefined);
                      setSendOpen(true);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg bg-gradient-to-r from-wolf-pink/15 to-wolf-gold/15 hover:from-wolf-pink/25 hover:to-wolf-gold/25 border border-wolf-pink/30 transition-all text-sm font-medium"
                  >
                    📤 Send Token
                  </button>
                  <button
                    onClick={() => setShowAgent(true)}
                    className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg bg-wolf-surface hover:bg-wolf-surface-hover border border-wolf-border/30 transition-all text-sm"
                  >
                    🤖 Ask AI Trader
                  </button>
                  <Link
                    to="/swap"
                    className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-wolf-surface hover:bg-wolf-surface-hover border border-wolf-border/30 transition-all text-sm"
                  >
                    🔄 Swap Tokens
                  </Link>
                  <Link
                    to="/liquidity"
                    className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-wolf-surface hover:bg-wolf-surface-hover border border-wolf-border/30 transition-all text-sm"
                  >
                    💧 Add Liquidity
                  </Link>
                  <Link
                    to="/pools"
                    className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-wolf-surface hover:bg-wolf-surface-hover border border-wolf-border/30 transition-all text-sm"
                  >
                    🏊 View Pools
                  </Link>
                  <Link
                    to="/farming"
                    className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-wolf-surface hover:bg-wolf-surface-hover border border-wolf-border/30 transition-all text-sm"
                  >
                    🌾 Farms
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {/* My Farm Stakes — auto-refreshes via shared farming context */}
          <div id="farming" className="wolf-card rounded-xl p-4 mt-4 scroll-mt-24">
            <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
              <h3 className="font-bold text-sm flex items-center gap-2">
                🌾 My Farm Stakes
                {userFarmStakes.length > 0 && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-wolf-pink/20 text-wolf-pink">
                    {userFarmStakes.length}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 text-[9px] uppercase tracking-wider text-wolf-green">
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-wolf-green opacity-60"></span>
                    <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-wolf-green"></span>
                  </span>
                  Manual refresh
                </span>
              </h3>
              <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                <span>
                  {userFarmStakes.length} active farming position
                  {userFarmStakes.length === 1 ? "" : "s"}
                </span>
                <button
                  onClick={() => farming.refresh()}
                  className="hover:text-foreground"
                  title="Refresh now"
                >
                  🔄
                </button>
                <Link to="/farming" className="text-wolf-pink hover:underline font-medium">
                  Open farms →
                </Link>
              </div>
            </div>
            {userFarmStakes.length === 0 ? (
              <p className="text-center text-muted-foreground py-6 text-sm">
                You haven't staked in any farm yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {userFarmStakes.map(({ pool, info }) => (
                  <div
                    key={pool.pid}
                    className="rounded-xl p-3 bg-wolf-surface/40 border border-wolf-border/20 hover:border-wolf-pink/30 transition-colors"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <div className="relative">
                          <img
                            src={pool.stakingLogo}
                            alt=""
                            className="w-7 h-7 rounded-full ring-1 ring-wolf-pink/30"
                            onError={(e) => {
                              (e.target as HTMLImageElement).src = "/images/wdex-logo.png";
                            }}
                          />
                          <img
                            src={pool.rewardLogo}
                            alt=""
                            className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full ring-1 ring-wolf-dark"
                            onError={(e) => {
                              (e.target as HTMLImageElement).src = "/images/wdex-logo.png";
                            }}
                          />
                        </div>
                        <div>
                          <div className="font-bold text-xs">
                            {pool.stakingSymbol} → {pool.rewardSymbol}
                          </div>
                          <div className="text-[9px] text-muted-foreground">
                            Pool #{pool.pid} · Est. APR{" "}
                            {Number.isFinite(pool.apr) && pool.apr >= 0 && pool.apr <= 999_999
                              ? `${pool.apr.toFixed(2)}%`
                              : "—"}
                          </div>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-md bg-wolf-green/15 text-wolf-green text-[9px] font-bold uppercase">
                        Active
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div>
                        <div className="text-[9px] uppercase text-muted-foreground">Staked</div>
                        <div className="font-bold">
                          {parseFloat(info!.amount).toLocaleString(undefined, {
                            maximumFractionDigits: 4,
                          })}{" "}
                          {pool.stakingSymbol}
                        </div>
                      </div>
                      <div>
                        <div className="text-[9px] uppercase text-muted-foreground">Pending</div>
                        <div className="font-bold text-wolf-gold">
                          {parseFloat(info!.pending).toLocaleString(undefined, {
                            maximumFractionDigits: 6,
                          })}{" "}
                          {pool.rewardSymbol}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      <SendTokenModal
        open={sendOpen}
        onClose={() => setSendOpen(false)}
        initialToken={sendInitToken}
      />
    </motion.div>
  );
}
