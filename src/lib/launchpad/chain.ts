import { ethers, type BigNumber } from "ethers";
import { CONTRACTS } from "@/config/contracts";
import {
  ANTI_BOT_MANAGER_ABI,
  BONDING_CURVE_ABI,
  FEE_MANAGER_ABI,
  LAUNCH_TOKEN_ABI,
  LAUNCHPAD_FACTORY_ABI,
  LP_LOCKER_ABI,
  REFERRAL_SYSTEM_ABI,
} from "@/config/launchpadAbis";
import { getReadProvider } from "@/lib/rpc";

export const BPS = 10_000;
export const MARKET_PAGE_SIZE = 30;
const { AddressZero } = ethers.constants;
const OWNABLE_ABI = ["function owner() view returns (address)"];

export type TradeSide = "buy" | "sell";
type Runner = ethers.Signer | ethers.providers.Provider;
type Settled<T extends Record<string, Promise<unknown>>> = { [K in keyof T]: Awaited<T[K]> | null };

async function safe<T>(request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch {
    return null;
  }
}

/** Resolves every request independently so one reverting view call does not blank the whole panel. */
export async function settleAll<T extends Record<string, Promise<unknown>>>(
  requests: T,
): Promise<Settled<T>> {
  const keys = Object.keys(requests) as Array<keyof T & string>;
  const values = await Promise.all(keys.map((key) => safe(requests[key])));
  return Object.fromEntries(keys.map((key, index) => [key, values[index]])) as Settled<T>;
}

export function contractAt(address: string, abi: ethers.ContractInterface, runner?: Runner) {
  return new ethers.Contract(address, abi, runner ?? getReadProvider());
}

export const factoryAt = (runner?: Runner) =>
  contractAt(CONTRACTS.LAUNCHPAD_FACTORY, LAUNCHPAD_FACTORY_ABI, runner);
export const curveAt = (address: string, runner?: Runner) =>
  contractAt(address, BONDING_CURVE_ABI, runner);
export const tokenAt = (address: string, runner?: Runner) =>
  contractAt(address, LAUNCH_TOKEN_ABI, runner);
export const antiBotAt = (runner?: Runner) =>
  contractAt(CONTRACTS.ANTI_BOT_MANAGER, ANTI_BOT_MANAGER_ABI, runner);
export const feeManagerAt = (runner?: Runner) =>
  contractAt(CONTRACTS.FEE_MANAGER, FEE_MANAGER_ABI, runner);
export const referralAt = (runner?: Runner) =>
  contractAt(CONTRACTS.REFERRAL_SYSTEM, REFERRAL_SYSTEM_ABI, runner);
export const lpLockerAt = (runner?: Runner) =>
  contractAt(CONTRACTS.LP_LOCKER, LP_LOCKER_ABI, runner);

export const isZeroAddress = (address?: string | null): boolean =>
  !address || address === AddressZero;

export interface LaunchpadLiquidityStatus {
  allowed: boolean;
  launchpadToken: boolean;
  graduated: boolean;
}

/** Identifies launchpad assets and prevents adding them to the AMM before curve migration completes. */
export async function getLaunchpadLiquidityStatus(
  tokenAddresses: string[],
): Promise<LaunchpadLiquidityStatus> {
  const candidates = [...new Set(tokenAddresses.map((address) => address.toLowerCase()))].filter(
    (address) => ethers.utils.isAddress(address) && address !== AddressZero.toLowerCase(),
  );
  const tokenInfo = await Promise.all(
    candidates.map(async (address) => {
      const info = await factoryAt().getTokenInfo(ethers.utils.getAddress(address));
      return { curve: String(info.curve ?? info[0] ?? AddressZero) };
    }),
  );
  const curves = tokenInfo.map((info) => info.curve).filter((curve) => !isZeroAddress(curve));
  if (curves.length === 0) return { allowed: true, launchpadToken: false, graduated: false };

  const graduated = await Promise.all(curves.map((curve) => curveAt(curve).graduated()));
  const allGraduated = graduated.every(Boolean);
  return { allowed: allGraduated, launchpadToken: true, graduated: allGraduated };
}

export async function assertLaunchpadLiquidityAllowed(tokenAddresses: string[]): Promise<void> {
  const status = await getLaunchpadLiquidityStatus(tokenAddresses);
  if (!status.allowed) {
    throw new Error(
      "This token is still on its bonding curve. Liquidity can be added after graduation and migration.",
    );
  }
}

/** Applies a basis-point discount, e.g. discountBps(amount, 100) keeps 99%. */
export function discountBps(amount: BigNumber, bps: number): BigNumber {
  return amount.mul(BPS - bps).div(BPS);
}

export function progressBpsToPercent(raw: BigNumber | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  return Math.min(100, Math.max(0, Number(raw.toString()) / 100));
}

const toNumberOrNull = (value: unknown): number | null =>
  value === null || value === undefined ? null : Number(value);

export async function ownerOf(address: string): Promise<string | null> {
  return safe(contractAt(address, OWNABLE_ABI).owner());
}

export interface CreatedToken {
  token: string;
  curve: string;
  creator: string;
}

const factoryInterface = new ethers.utils.Interface(LAUNCHPAD_FACTORY_ABI);

/** Extracts the TokenCreated event emitted by the factory from a confirmed receipt. */
export function findTokenCreated(logs: ReadonlyArray<ethers.providers.Log>): CreatedToken | null {
  for (const log of logs) {
    if (log.address.toLowerCase() !== CONTRACTS.LAUNCHPAD_FACTORY.toLowerCase()) continue;
    try {
      const parsed = factoryInterface.parseLog(log);
      if (parsed.name === "TokenCreated") {
        return {
          token: parsed.args.token as string,
          curve: parsed.args.bondingCurve as string,
          creator: parsed.args.creator as string,
        };
      }
    } catch {
      // Logs from other contracts or events do not match the factory ABI.
    }
  }
  return null;
}

export interface TokenMeta {
  name: string | null;
  symbol: string | null;
  decimals: number;
}

export async function fetchTokenMeta(token: string): Promise<TokenMeta> {
  const t = tokenAt(token);
  const r = await settleAll({ name: t.name(), symbol: t.symbol(), decimals: t.decimals() });
  return { name: r.name ?? null, symbol: r.symbol ?? null, decimals: Number(r.decimals ?? 18) };
}

export async function fetchTokenBalance(token: string, account: string): Promise<BigNumber | null> {
  return safe(tokenAt(token).balanceOf(account));
}

export async function fetchTokenAllowance(
  token: string,
  owner: string,
  spender: string,
): Promise<BigNumber | null> {
  return safe(tokenAt(token).allowance(owner, spender));
}

export interface LaunchTokenSummary {
  token: string;
  curve: string;
  creator: string;
  name: string | null;
  symbol: string | null;
  decimals: number;
  totalSupply: BigNumber | null;
  priceWei: BigNumber | null;
  marketCapWei: BigNumber | null;
  raisedWei: BigNumber | null;
  progress: number | null;
  graduated: boolean | null;
  graduationReady: boolean | null;
  trades24h: number | null;
  change24hPercent: number | null;
}

const curveEvents = new ethers.utils.Interface(BONDING_CURVE_ABI);
const TRADE_TOPICS = [curveEvents.getEventTopic("Bought"), curveEvents.getEventTopic("Sold")];
const SECONDS_PER_DAY = 86_400;
const BLOCK_TIME_SAMPLE = 200;

export interface TradeWindow {
  trades24h: number;
  change24hPercent: number | null;
}

/** Estimates the block range covering the given number of seconds from the observed block time of recent blocks. */
export async function blockRangeForSeconds(provider: ethers.providers.Provider, seconds: number) {
  const latest = await provider.getBlockNumber();
  const sampleNumber = Math.max(0, latest - BLOCK_TIME_SAMPLE);
  const [head, sample] = await Promise.all([
    provider.getBlock(latest),
    provider.getBlock(sampleNumber),
  ]);
  const blocksSampled = latest - sampleNumber;
  const secondsPerBlock =
    blocksSampled > 0 && head.timestamp > sample.timestamp
      ? (head.timestamp - sample.timestamp) / blocksSampled
      : 2;
  return { latest, fromBlock: Math.max(0, latest - Math.ceil(seconds / secondsPerBlock)) };
}

/** Reads 24-hour curve events for several tokens in shared block chunks. */
export async function fetchCurveTradeWindows(
  entries: Array<{ curve: string; currentPrice: BigNumber }>,
): Promise<Record<string, TradeWindow | null>> {
  const uniqueCurves = [...new Set(entries.map(({ curve }) => curve.toLowerCase()))];
  if (uniqueCurves.length === 0) return {};

  const provider = getReadProvider();
  const range = await safe(blockRangeForSeconds(provider, SECONDS_PER_DAY));
  if (!range) return Object.fromEntries(uniqueCurves.map((curve) => [curve, null]));
  const logs = await safe(
    getMultiAddressLogsInChunks(
      provider,
      uniqueCurves,
      [TRADE_TOPICS],
      range.fromBlock,
      range.latest,
    ),
  );
  if (!logs) return Object.fromEntries(uniqueCurves.map((curve) => [curve, null]));

  const priceByCurve = new Map<string, BigNumber>();
  const tradesByCurve = new Map<string, number>();
  const ordered = [...logs].sort(
    (a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex,
  );
  for (const log of ordered) {
    const key = log.address.toLowerCase();
    const parsed = curveEvents.parseLog(log);
    if (!priceByCurve.has(key)) priceByCurve.set(key, parsed.args.price as BigNumber);
    tradesByCurve.set(key, (tradesByCurve.get(key) ?? 0) + 1);
  }

  return Object.fromEntries(
    entries.map(({ curve, currentPrice }) => {
      const key = curve.toLowerCase();
      const firstPrice = priceByCurve.get(key);
      const change24hPercent =
        firstPrice && !firstPrice.isZero()
          ? Number(currentPrice.sub(firstPrice).mul(10_000).div(firstPrice).toString()) / 100
          : null;
      return [key, { trades24h: tradesByCurve.get(key) ?? 0, change24hPercent }];
    }),
  );
}

export async function fetchCurveTradeWindow(
  curve: string,
  currentPrice: BigNumber,
): Promise<TradeWindow | null> {
  const windows = await fetchCurveTradeWindows([{ curve, currentPrice }]);
  return windows[curve.toLowerCase()] ?? null;
}

/**
 * Virtual-curve market cap in native wei, computed from the curve's reserves as the ABI defines them:
 * virtualEthReserves / virtualTokenReserves multiplied by TOTAL_SUPPLY.
 */
export function virtualMarketCapWei(
  virtualTokenReserves: BigNumber | null,
  virtualEthReserves: BigNumber | null,
  totalSupply: BigNumber | null,
): BigNumber | null {
  if (!virtualTokenReserves || virtualTokenReserves.isZero() || !virtualEthReserves || !totalSupply)
    return null;
  return virtualEthReserves.mul(totalSupply).div(virtualTokenReserves);
}

interface StaticTokenInfo {
  curve: string;
  creator: string;
  name: string | null;
  symbol: string | null;
  decimals: number;
  totalSupply: BigNumber | null;
  cacheable: boolean;
}

const staticTokenInfoCache = new Map<string, Promise<StaticTokenInfo>>();

async function readStaticTokenInfo(token: string): Promise<StaticTokenInfo> {
  const key = token.toLowerCase();
  const cached = staticTokenInfoCache.get(key);
  if (cached) return cached;

  const pending = (async (): Promise<StaticTokenInfo> => {
    const [info, identity] = await Promise.all([
      safe(factoryAt().getTokenInfo(token)) as Promise<{ curve?: string; creator?: string } | null>,
      settleAll({
        name: tokenAt(token).name(),
        symbol: tokenAt(token).symbol(),
        decimals: tokenAt(token).decimals(),
        totalSupply: tokenAt(token).totalSupply(),
      }),
    ]);
    const complete = Boolean(
      info?.curve &&
      info.creator &&
      identity.name &&
      identity.symbol &&
      identity.decimals !== null &&
      identity.totalSupply,
    );
    return {
      curve: info?.curve ?? AddressZero,
      creator: info?.creator ?? AddressZero,
      name: identity.name == null ? null : String(identity.name),
      symbol: identity.symbol == null ? null : String(identity.symbol),
      decimals: Number(identity.decimals ?? 18),
      totalSupply: (identity.totalSupply ?? null) as BigNumber | null,
      cacheable: complete,
    };
  })();

  staticTokenInfoCache.set(key, pending);
  try {
    const result = await pending;
    if (!result.cacheable) staticTokenInfoCache.delete(key);
    if (staticTokenInfoCache.size > 300) {
      const oldest = staticTokenInfoCache.keys().next().value;
      if (oldest) staticTokenInfoCache.delete(oldest);
    }
    return result;
  } catch (error) {
    staticTokenInfoCache.delete(key);
    throw error;
  }
}

async function readTokenSummary(token: string): Promise<LaunchTokenSummary> {
  const identity = await readStaticTokenInfo(token);
  const { curve, creator } = identity;
  const market = isZeroAddress(curve)
    ? null
    : await settleAll({
        price: curveAt(curve).getCurrentPrice(),
        reserves: curveAt(curve).getReserves(),
        curveTotalSupply: curveAt(curve).TOTAL_SUPPLY(),
        raised: curveAt(curve).realEthReserves(),
        progress: curveAt(curve).getProgress(),
        graduated: curveAt(curve).graduated(),
        ready: curveAt(curve).isGraduationReady(),
      });
  return {
    token,
    curve,
    creator,
    name: identity.name,
    symbol: identity.symbol,
    decimals: identity.decimals,
    totalSupply: identity.totalSupply,
    priceWei: market?.price ?? null,
    marketCapWei: virtualMarketCapWei(
      market?.reserves?.[0] ?? null,
      market?.reserves?.[1] ?? null,
      market?.curveTotalSupply ?? identity.totalSupply,
    ),
    raisedWei: market?.raised ?? null,
    progress: progressBpsToPercent(market?.progress),
    graduated: market?.graduated ?? null,
    graduationReady: market?.ready ?? null,
    trades24h: null,
    change24hPercent: null,
  };
}

/** Fetch a bounded newest-first page so older launches can be loaded on demand. */
export async function fetchLaunchpadTokens(offset = 0): Promise<LaunchTokenSummary[]> {
  const all: string[] = await factoryAt().getAllTokens();
  const start = Math.max(0, Math.floor(offset));
  const newestFirst = [...all].reverse().slice(start, start + MARKET_PAGE_SIZE);
  return Promise.all(newestFirst.map(readTokenSummary));
}

export interface MigrationStatus {
  status: number;
  progress: number | null;
  ready: boolean;
  isGraduated: boolean;
  pairAddress: string;
}

export interface CurveDetail {
  token: string;
  curve: string;
  creator: string;
  name: string | null;
  symbol: string | null;
  decimals: number;
  totalSupply: BigNumber | null;
  curveTotalSupply: BigNumber | null;
  virtualMarketCapWei: BigNumber | null;
  tokenOwner: string | null;
  tradingEnabled: boolean | null;
  curveOwner: string | null;
  paused: boolean | null;
  graduated: boolean | null;
  graduationReady: boolean | null;
  migrationInProgress: boolean | null;
  pair: string | null;
  virtualTokenReserves: BigNumber | null;
  virtualEthReserves: BigNumber | null;
  realTokenReserves: BigNumber | null;
  realEthReserves: BigNumber | null;
  priceWei: BigNumber | null;
  progress: number | null;
  protocolFeeBps: number | null;
  creatorFeeBps: number | null;
  maxFeeBps: number | null;
  feeRecipient: string | null;
  maxBuyEth: BigNumber | null;
  maxBuyPerWallet: BigNumber | null;
  antiSnipeActive: boolean | null;
  antiSnipeDuration: number | null;
  cooldownSeconds: number | null;
  launchTime: number | null;
  accumulatedCreatorFee: BigNumber | null;
  minBuyEth: BigNumber | null;
  migration: MigrationStatus | null;
}

export async function fetchCurveDetail(token: string): Promise<CurveDetail | null> {
  const info = await factoryAt().getTokenInfo(token);
  const curve: string = info.curve;
  if (isZeroAddress(curve)) return null;

  const t = tokenAt(token);
  const c = curveAt(curve);
  const [identity, tokenState, curveState] = await Promise.all([
    settleAll({
      name: t.name(),
      symbol: t.symbol(),
      decimals: t.decimals(),
      totalSupply: t.totalSupply(),
    }),
    settleAll({ owner: t.owner(), tradingEnabled: t.tradingEnabled() }),
    settleAll({
      owner: c.owner(),
      paused: c.paused(),
      graduated: c.graduated(),
      graduationReady: c.isGraduationReady(),
      migrationInProgress: c.migrationInProgress(),
      pair: c.pair(),
      reserves: c.getReserves(),
      curveTotalSupply: c.TOTAL_SUPPLY(),
      priceWei: c.getCurrentPrice(),
      progress: c.getProgress(),
      protocolFeeBps: c.protocolFeeBps(),
      creatorFeeBps: c.creatorFeeBps(),
      maxFeeBps: c.MAX_FEE_BPS(),
      feeRecipient: c.feeRecipient(),
      maxBuyEth: c.maxBuyEth(),
      maxBuyPerWallet: c.maxBuyPerWallet(),
      antiSnipeActive: c.isAntiSnipeActive(),
      antiSnipeDuration: c.antiSnipeDuration(),
      cooldownSeconds: c.cooldownSeconds(),
      launchTime: c.launchTime(),
      accumulatedCreatorFee: c.accumulatedCreatorFee(),
      minBuyEth: c.MIN_BUY_ETH(),
      migration: c.getMigrationStatus(),
    }),
  ]);

  const reserves = curveState.reserves;
  const migration = curveState.migration;
  return {
    token,
    curve,
    creator: info.creator,
    name: identity.name ?? null,
    symbol: identity.symbol ?? null,
    decimals: Number(identity.decimals ?? 18),
    totalSupply: identity.totalSupply,
    curveTotalSupply: curveState.curveTotalSupply ?? null,
    virtualMarketCapWei: virtualMarketCapWei(
      reserves?.[0] ?? null,
      reserves?.[1] ?? null,
      curveState.curveTotalSupply ?? identity.totalSupply,
    ),
    tokenOwner: tokenState.owner ?? null,
    tradingEnabled: tokenState.tradingEnabled ?? null,
    curveOwner: curveState.owner ?? null,
    paused: curveState.paused ?? null,
    graduated: curveState.graduated ?? null,
    graduationReady: curveState.graduationReady ?? null,
    migrationInProgress: curveState.migrationInProgress ?? null,
    pair: curveState.pair ?? null,
    virtualTokenReserves: reserves?.[0] ?? null,
    virtualEthReserves: reserves?.[1] ?? null,
    realTokenReserves: reserves?.[2] ?? null,
    realEthReserves: reserves?.[3] ?? null,
    priceWei: curveState.priceWei,
    progress: progressBpsToPercent(curveState.progress),
    protocolFeeBps: toNumberOrNull(curveState.protocolFeeBps),
    creatorFeeBps: toNumberOrNull(curveState.creatorFeeBps),
    maxFeeBps: toNumberOrNull(curveState.maxFeeBps),
    feeRecipient: curveState.feeRecipient ?? null,
    maxBuyEth: curveState.maxBuyEth,
    maxBuyPerWallet: curveState.maxBuyPerWallet,
    antiSnipeActive: curveState.antiSnipeActive ?? null,
    antiSnipeDuration: toNumberOrNull(curveState.antiSnipeDuration),
    cooldownSeconds: toNumberOrNull(curveState.cooldownSeconds),
    launchTime: toNumberOrNull(curveState.launchTime),
    accumulatedCreatorFee: curveState.accumulatedCreatorFee,
    minBuyEth: curveState.minBuyEth,
    migration: migration
      ? {
          status: Number(migration[0]),
          progress: progressBpsToPercent(migration[1]),
          ready: Boolean(migration[2]),
          isGraduated: Boolean(migration[3]),
          pairAddress: migration[4] as string,
        }
      : null,
  };
}

export const ACTIVITY_WINDOW_SECONDS = 1 * SECONDS_PER_DAY;
const MAX_ACTIVITY_LOGS = 500;
const MAX_HOLDER_CANDIDATES = 25;
const tokenEvents = new ethers.utils.Interface(LAUNCH_TOKEN_ABI);
const TRANSFER_TOPIC = tokenEvents.getEventTopic("Transfer");

export interface CurveTrade {
  side: TradeSide;
  txHash: string;
  logIndex: number;
  account: string;
  ethWei: BigNumber;
  tokenAmount: BigNumber;
  priceWei: BigNumber;
  blockNumber: number;
  timestamp: number;
}

export interface TokenHolder {
  address: string;
  balance: BigNumber;
}

export interface CurveActivity {
  /** Ascending by block, so the earliest trade in any window comes first. */
  trades: CurveTrade[];
  /** Positive balances among recent recipients and the bonding curve, not a complete holder list. */
  holders: TokenHolder[];
  /** ERC-20 supply; holderBlock is null when the RPC could only serve separate latest reads. */
  holderSupply: BigNumber;
  holderBlock: number | null;
  windowSeconds: number;
  /** Latest block covered by the trades; live sync resumes from the next block. */
  headBlock: number;
  /** True when the activity window contained more events than the client loads. */
  tradesTruncated: boolean;
  /** True when trades came from the quick Supabase cache and holders are still unavailable. */
  partial?: boolean;
}

const sortLogs = (logs: ethers.providers.Log[]) =>
  [...logs].sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex);

/** The LitVM RPC rejects eth_getLogs ranges above 3000 blocks, so long windows are fetched in chunks. */
const MAX_LOG_BLOCK_RANGE = 3000;
const RECENT_ACTIVITY_BLOCK_WINDOW = 12_000;
const LOG_REQUEST_CONCURRENCY = 25;

async function getMultiAddressLogsInChunks(
  provider: ethers.providers.StaticJsonRpcProvider,
  addresses: string[],
  topics: ethers.providers.Filter["topics"],
  fromBlock: number,
  toBlock: number,
): Promise<ethers.providers.Log[]> {
  const chunks: { from: number; to: number }[] = [];
  for (let from = fromBlock; from <= toBlock; from += MAX_LOG_BLOCK_RANGE) {
    chunks.push({ from, to: Math.min(from + MAX_LOG_BLOCK_RANGE - 1, toBlock) });
  }

  const results: ethers.providers.Log[][] = [];
  for (let i = 0; i < chunks.length; i += LOG_REQUEST_CONCURRENCY) {
    const batch = await Promise.all(
      chunks.slice(i, i + LOG_REQUEST_CONCURRENCY).map(async (chunk) => {
        const rawLogs = (await provider.send("eth_getLogs", [
          {
            address: addresses,
            topics,
            fromBlock: ethers.utils.hexValue(chunk.from),
            toBlock: ethers.utils.hexValue(chunk.to),
          },
        ])) as Array<{
          address: string;
          blockHash: string;
          blockNumber: string;
          data: string;
          logIndex: string;
          removed: boolean;
          topics: string[];
          transactionHash: string;
          transactionIndex: string;
        }>;
        return rawLogs.map(
          (log): ethers.providers.Log => ({
            ...log,
            blockNumber: ethers.BigNumber.from(log.blockNumber).toNumber(),
            logIndex: ethers.BigNumber.from(log.logIndex).toNumber(),
            transactionIndex: ethers.BigNumber.from(log.transactionIndex).toNumber(),
          }),
        );
      }),
    );
    results.push(...batch);
  }
  return results.flat();
}

async function getLogsInChunks(
  provider: ethers.providers.Provider,
  filter: Pick<ethers.providers.Filter, "address" | "topics">,
  fromBlock: number,
  toBlock: number,
): Promise<ethers.providers.Log[]> {
  const chunks: { from: number; to: number }[] = [];
  for (let from = fromBlock; from <= toBlock; from += MAX_LOG_BLOCK_RANGE) {
    chunks.push({ from, to: Math.min(from + MAX_LOG_BLOCK_RANGE - 1, toBlock) });
  }
  const results: ethers.providers.Log[][] = [];
  for (let i = 0; i < chunks.length; i += LOG_REQUEST_CONCURRENCY) {
    const batch = await Promise.all(
      chunks
        .slice(i, i + LOG_REQUEST_CONCURRENCY)
        .map((chunk) => provider.getLogs({ ...filter, fromBlock: chunk.from, toBlock: chunk.to })),
    );
    results.push(...batch);
  }
  return results.flat();
}

const tradeKey = (trade: CurveTrade) => `${trade.txHash}:${trade.logIndex}`;
const blockTimestampCache = new Map<number, Promise<number | null>>();
const MAX_CACHED_BLOCK_TIMESTAMPS = 10_000;

async function getBlockTimestamp(
  provider: ethers.providers.Provider,
  blockNumber: number,
): Promise<number | null> {
  const cached = blockTimestampCache.get(blockNumber);
  if (cached) return cached;

  const pending = provider
    .getBlock(blockNumber)
    .then((block) => block.timestamp)
    .catch(() => null);
  blockTimestampCache.set(blockNumber, pending);
  if (blockTimestampCache.size > MAX_CACHED_BLOCK_TIMESTAMPS) {
    const oldest = blockTimestampCache.keys().next().value;
    if (oldest !== undefined) blockTimestampCache.delete(oldest);
  }
  const timestamp = await pending;
  if (timestamp === null && blockTimestampCache.get(blockNumber) === pending) {
    blockTimestampCache.delete(blockNumber);
  }
  return timestamp;
}

async function parseTradeLogs(
  provider: ethers.providers.Provider,
  logs: ethers.providers.Log[],
): Promise<CurveTrade[]> {
  const blockNumbers = [...new Set(logs.map((log) => log.blockNumber))];
  const timestamps = await Promise.all(
    blockNumbers.map(
      async (number) => [number, await getBlockTimestamp(provider, number)] as const,
    ),
  );
  const timestampByBlock = new Map<number, number>(
    timestamps.filter((entry): entry is readonly [number, number] => entry[1] !== null),
  );

  return logs.map((log): CurveTrade => {
    const parsed = curveEvents.parseLog(log);
    const isBuy = parsed.name === "Bought";
    const args = parsed.args;
    return {
      side: isBuy ? "buy" : "sell",
      txHash: log.transactionHash,
      logIndex: log.logIndex,
      account: (isBuy ? args.buyer : args.seller) as string,
      ethWei: isBuy
        ? (args.ethIn as BigNumber).sub(args.ethRefunded as BigNumber)
        : (args.ethOut as BigNumber),
      tokenAmount: (isBuy ? args.tokensOut : args.tokensIn) as BigNumber,
      priceWei: args.price as BigNumber,
      blockNumber: log.blockNumber,
      timestamp: timestampByBlock.get(log.blockNumber) ?? 0,
    };
  });
}

const pendingTradeIndexHashes = new Set<string>();

/** Persist a small verified-by-contract trade sample so later chart visits can hydrate from Supabase. */
function indexRecentTrades(trades: CurveTrade[], token: string) {
  if (typeof window === "undefined") return;
  const hashes = [...new Set(trades.map((trade) => trade.txHash))]
    .slice(-20)
    .filter((hash) => !pendingTradeIndexHashes.has(hash));
  if (hashes.length === 0) return;
  hashes.forEach((hash) => pendingTradeIndexHashes.add(hash));

  void Promise.all(
    hashes.map(async (transactionHash) => {
      try {
        const response = await fetch("/api/public/launchpad-trades", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transactionHash, token }),
        });
        if (!response.ok) pendingTradeIndexHashes.delete(transactionHash);
      } catch {
        pendingTradeIndexHashes.delete(transactionHash);
      }
    }),
  );
  if (pendingTradeIndexHashes.size > 1_000) pendingTradeIndexHashes.clear();
}

/** Builds a bounded holder snapshot from recent transfer participants plus known holders. */
async function fetchHolderSnapshot(
  token: string,
  curve: string,
  transferLogs: ethers.providers.Log[],
  latestBlock: number,
  knownAddresses: string[] = [],
) {
  const curveAddress = curve.toLowerCase();
  const recentParticipants = transferLogs.flatMap((log) => {
    try {
      const parsed = tokenEvents.parseLog(log);
      return [parsed.args.from as string, parsed.args.to as string];
    } catch {
      return [];
    }
  });
  const candidates = [...knownAddresses, ...recentParticipants]
    .map((address) => address.toLowerCase())
    .filter((address) => !isZeroAddress(address) && address !== curveAddress);
  const uniqueAddresses = [...new Set(candidates)].slice(-MAX_HOLDER_CANDIDATES);
  const recipients = [...uniqueAddresses, curveAddress];
  const tokenContract = tokenAt(token);
  const readBalances = (blockTag: number | "latest") =>
    Promise.all([
      tokenContract.totalSupply({ blockTag }) as Promise<BigNumber>,
      ...recipients.map(
        (address) => tokenContract.balanceOf(address, { blockTag }) as Promise<BigNumber>,
      ),
    ]);

  let holderBlock: number | null = latestBlock;
  let amounts: BigNumber[];
  try {
    amounts = await readBalances(latestBlock);
  } catch {
    // Public RPC nodes may prune historical state while a holder snapshot is being read.
    holderBlock = null;
    amounts = await readBalances("latest");
  }
  const [holderSupply, ...balances] = amounts;
  const holders = recipients
    .map((address, index) => ({ address, balance: balances[index] }))
    .filter((holder) => holder.balance.gt(0))
    .sort((a, b) => (b.balance.gt(a.balance) ? 1 : b.balance.lt(a.balance) ? -1 : 0));
  return { holderBlock, holderSupply, holders };
}

/** Reads Bought and Sold events and recent token transfers for the activity window. */
export async function fetchCurveActivity(curve: string, token: string): Promise<CurveActivity> {
  const provider = getReadProvider();
  const range = await blockRangeForSeconds(provider, ACTIVITY_WINDOW_SECONDS);
  const activityLogs = await getMultiAddressLogsInChunks(
    provider,
    [curve, token],
    [[...TRADE_TOPICS, TRANSFER_TOPIC]],
    range.fromBlock,
    range.latest,
  );
  const tradeLogs = activityLogs.filter((log) => log.address.toLowerCase() === curve.toLowerCase());
  const transferLogs = activityLogs.filter(
    (log) => log.address.toLowerCase() === token.toLowerCase(),
  );
  const trades = await parseTradeLogs(provider, sortLogs(tradeLogs).slice(-MAX_ACTIVITY_LOGS));
  indexRecentTrades(trades, token);
  const holderData = await fetchHolderSnapshot(token, curve, transferLogs, range.latest);

  return {
    trades,
    tradesTruncated: tradeLogs.length > MAX_ACTIVITY_LOGS,
    holders: holderData.holders,
    holderSupply: holderData.holderSupply,
    holderBlock: holderData.holderBlock,
    windowSeconds: ACTIVITY_WINDOW_SECONDS,
    headBlock: range.latest,
  };
}

/** Fetches a short recent block window so the chart can render before full history and holders load. */
export async function fetchRecentCurveActivity(
  curve: string,
  token: string,
): Promise<CurveActivity> {
  const provider = getReadProvider();
  const latest = await provider.getBlockNumber();
  const fromBlock = Math.max(0, latest - RECENT_ACTIVITY_BLOCK_WINDOW + 1);
  const logs = await getLogsInChunks(
    provider,
    { address: curve, topics: [TRADE_TOPICS] },
    fromBlock,
    latest,
  );
  const recentLogs = sortLogs(logs).slice(-50);
  const trades = await parseTradeLogs(provider, recentLogs);
  indexRecentTrades(trades, token);

  return {
    trades,
    tradesTruncated: logs.length > recentLogs.length,
    holders: [],
    holderSupply: ethers.BigNumber.from(0),
    holderBlock: null,
    windowSeconds: ACTIVITY_WINDOW_SECONDS,
    headBlock: latest,
    partial: true,
  };
}

const MAX_LIVE_TRADES = 1_000;

/** Appends confirmed curve trades and refreshes recent holder balances from new token transfers. */
export async function syncCurveTrades(
  current: CurveActivity,
  curve: string,
  token: string,
): Promise<CurveActivity> {
  const provider = getReadProvider();
  const latest = await provider.getBlockNumber();
  if (latest <= current.headBlock) return current;

  const [tradeLogs, transferLogs] = await Promise.all([
    getLogsInChunks(
      provider,
      { address: curve, topics: [TRADE_TOPICS] },
      current.headBlock + 1,
      latest,
    ),
    getLogsInChunks(
      provider,
      { address: token, topics: [TRANSFER_TOPIC] },
      current.headBlock + 1,
      latest,
    ),
  ]);
  const fresh = await parseTradeLogs(provider, sortLogs(tradeLogs));
  indexRecentTrades(fresh, token);
  const seen = new Set(current.trades.map(tradeKey));
  const trades = [...current.trades, ...fresh.filter((trade) => !seen.has(tradeKey(trade)))].slice(
    -MAX_LIVE_TRADES,
  );
  const hasNewActivity = tradeLogs.length > 0 || transferLogs.length > 0;
  const holderData = hasNewActivity
    ? await fetchHolderSnapshot(token, curve, transferLogs, latest, [
        ...current.holders.map((holder) => holder.address),
        ...fresh.map((trade) => trade.account),
      ])
    : current;
  return {
    ...current,
    trades,
    holders: holderData.holders,
    holderSupply: holderData.holderSupply,
    holderBlock: holderData.holderBlock,
    headBlock: latest,
  };
}

export async function fetchCurveUserState(curve: string, user: string) {
  const c = curveAt(curve);
  const r = await settleAll({
    boughtEth: c.boughtEth(user),
    lastTradeTimestamp: c.lastTradeTimestamp(user),
  });
  return {
    boughtEth: (r.boughtEth ?? null) as BigNumber | null,
    lastTradeTimestamp: toNumberOrNull(r.lastTradeTimestamp),
  };
}

/** Estimates output with the curve's own getAmountOut, after the protocol and creator fee bps. */
export async function quoteCurve(
  curve: string,
  side: TradeSide,
  amount: BigNumber,
  feeBps: number,
): Promise<BigNumber> {
  const c = curveAt(curve);
  const [vToken, vEth] = await c.getReserves();
  if (side === "buy") {
    return c.getAmountOut(discountBps(amount, feeBps), vEth, vToken);
  }
  const grossEth = await c.getAmountOut(amount, vToken, vEth);
  return discountBps(grossEth, feeBps);
}

export async function fetchAntiBotCheck(user: string, ethWei: BigNumber): Promise<boolean | null> {
  return safe(antiBotAt().check(user, ethWei));
}

export async function fetchFactoryInfo() {
  const f = factoryAt();
  const r = await settleAll({
    creationFee: f.creationFee(),
    feeRecipient: f.feeRecipient(),
    router: f.router(),
    owner: f.owner(),
    allTokensLength: f.allTokensLength(),
  });
  return {
    creationFee: (r.creationFee ?? null) as BigNumber | null,
    feeRecipient: (r.feeRecipient ?? null) as string | null,
    router: (r.router ?? null) as string | null,
    owner: (r.owner ?? null) as string | null,
    allTokensLength: toNumberOrNull(r.allTokensLength),
  };
}

export type FactoryInfo = Awaited<ReturnType<typeof fetchFactoryInfo>>;

export async function fetchFeeManagerState(user: string | null) {
  const fm = feeManagerAt();
  return settleAll({
    balance: fm.getBalance(),
    owner: fm.owner(),
    treasury: fm.treasury(),
    team: fm.team(),
    marketing: fm.marketing(),
    treasuryBps: fm.treasuryBps(),
    teamBps: fm.teamBps(),
    marketingBps: fm.marketingBps(),
    isCollector: user ? fm.isCollector(user) : Promise.resolve(null),
  });
}

export async function fetchReferralState(user: string | null) {
  const ref = referralAt();
  const r = await settleAll({
    feeBps: ref.referralFeeBps(),
    feeManager: ref.feeManager(),
    owner: ref.owner(),
    info: user ? ref.getReferralInfo(user) : Promise.resolve(null),
  });
  const info = r.info;
  return {
    feeBps: toNumberOrNull(r.feeBps),
    feeManager: (r.feeManager ?? null) as string | null,
    owner: (r.owner ?? null) as string | null,
    referrer: info ? (info[0] as string) : null,
    earnings: info ? (info[1] as BigNumber) : null,
    referredCount: info ? Number(info[2]) : null,
  };
}

export interface LockRecord {
  id: string;
  owner: string;
  token: string;
  amount: BigNumber;
  unlockTime: number;
  withdrawn: boolean;
}

export async function fetchLpLockerState(user: string | null) {
  const locker = lpLockerAt();
  const r = await settleAll({
    owner: locker.owner(),
    minDuration: locker.minLockDuration(),
    maxDuration: locker.maxLockDuration(),
    lockIds: user ? locker.getUserLocks(user) : Promise.resolve([]),
  });
  const ids: BigNumber[] = r.lockIds ?? [];
  const records = await Promise.all(
    ids.map(async (id): Promise<LockRecord | null> => {
      const lock = (await safe(locker.locks(id))) as unknown[] | null;
      if (!lock) return null;
      return {
        id: id.toString(),
        owner: lock[0] as string,
        token: lock[1] as string,
        amount: lock[2] as BigNumber,
        unlockTime: Number(lock[3]),
        withdrawn: Boolean(lock[4]),
      };
    }),
  );
  return {
    owner: (r.owner ?? null) as string | null,
    minDuration: toNumberOrNull(r.minDuration),
    maxDuration: toNumberOrNull(r.maxDuration),
    locks: records.filter((lock): lock is LockRecord => lock !== null),
  };
}

export async function fetchAntiBotState(user: string | null) {
  const bot = antiBotAt();
  const r = await settleAll({
    owner: bot.owner(),
    cooldownTime: bot.cooldownTime(),
    maxTxAmount: bot.maxTxAmount(),
    whitelistEnabled: bot.whitelistEnabled(),
    minCooldown: bot.MIN_COOLDOWN(),
    maxCooldown: bot.MAX_COOLDOWN(),
    maxTxLimit: bot.MAX_TX_LIMIT(),
    userStatus: user ? bot.getUserStatus(user) : Promise.resolve(null),
  });
  const status = r.userStatus;
  return {
    owner: (r.owner ?? null) as string | null,
    cooldownTime: toNumberOrNull(r.cooldownTime),
    maxTxAmount: (r.maxTxAmount ?? null) as BigNumber | null,
    whitelistEnabled: (r.whitelistEnabled ?? null) as boolean | null,
    minCooldown: toNumberOrNull(r.minCooldown),
    maxCooldown: toNumberOrNull(r.maxCooldown),
    maxTxLimit: (r.maxTxLimit ?? null) as BigNumber | null,
    userStatus: status
      ? {
          blacklisted: Boolean(status[0]),
          whitelisted: Boolean(status[1]),
          lastTransaction: Number(status[2]),
          canTrade: Boolean(status[3]),
        }
      : null,
  };
}
