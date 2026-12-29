import { ethers } from "ethers";
import {
  AGGREGATOR_ABI,
  CASINO_ABI,
  DNS_BASE_REGISTRAR_ABI,
  DNS_CONTROLLER_ABI,
  DNS_REGISTRY_ABI,
  DNS_RESOLVER_ABI,
  FARMING_ABI,
  ROUTER_ABI,
} from "@/config/abis";
import { CHAIN_CONFIG, CONTRACTS } from "@/config/contracts";
import type { AirdropTaskKey } from "@/lib/airdrop";

/**
 * Server-side proof that a wallet actually completed an airdrop task today.
 * Each task requires a successful transaction sent by the wallet itself during
 * the current UTC day calling an allowed user-facing function on the contract.
 * Admin/owner-only methods are explicitly excluded.
 */

function selectorsFromAbi(abi: string[], names: readonly string[]): Set<string> {
  const iface = new ethers.utils.Interface(abi);
  return new Set(names.map((name) => iface.getSighash(name).toLowerCase()));
}

const lower = (address: string) => address.toLowerCase();

const CONTRACT_SELECTORS: Record<string, Set<string>> = {
  [lower(CONTRACTS.AGGREGATOR)]: selectorsFromAbi(AGGREGATOR_ABI, ["executeSwap"]),
  [lower(CONTRACTS.FARMING)]: selectorsFromAbi(FARMING_ABI, [
    "deposit",
    "withdraw",
    "emergencyWithdraw",
  ]),
  [lower(CONTRACTS.CASINO)]: selectorsFromAbi(CASINO_ABI, [
    "playCoinflip",
    "playLuckyWheel",
    "playPlinko",
    "playRoulette",
    "playRPS",
    "playSlot",
    "playSpinToWin",
    "playVideoPoker",
  ]),
  [lower(CONTRACTS.DNS_CONTROLLER)]: selectorsFromAbi(DNS_CONTROLLER_ABI, [
    "commit",
    "register",
    "renew",
  ]),
  [lower(CONTRACTS.DNS_RESOLVER)]: selectorsFromAbi(DNS_RESOLVER_ABI, [
    "setAddress",
    "setContentHash",
    "setText",
    "setReverse",
  ]),
  [lower(CONTRACTS.DNS_BASE_REGISTRAR)]: selectorsFromAbi(DNS_BASE_REGISTRAR_ABI, [
    "approve",
    "transferFrom",
    "reclaim",
    "burn",
  ]),
  [lower(CONTRACTS.DNS_REGISTRY)]: selectorsFromAbi(DNS_REGISTRY_ABI, [
    "setOwner",
    "setResolver",
    "setTTL",
    "setSubnodeOwner",
  ]),
};

const ROUTER_SWAP_SELECTORS = selectorsFromAbi(ROUTER_ABI, [
  "swapExactTokensForTokens",
  "swapTokensForExactTokens",
  "swapExactETHForTokens",
  "swapTokensForExactETH",
  "swapExactTokensForETH",
  "swapETHForExactTokens",
  "swapExactTokensForTokensSupportingFeeOnTransferTokens",
  "swapExactETHForTokensSupportingFeeOnTransferTokens",
  "swapExactTokensForETHSupportingFeeOnTransferTokens",
]);

const ROUTER_ADD_LIQUIDITY_SELECTORS = selectorsFromAbi(ROUTER_ABI, [
  "addLiquidity",
  "addLiquidityETH",
]);

const TASK_ALLOWED_SELECTORS: Record<AirdropTaskKey, Record<string, Set<string>>> = {
  swap: {
    [lower(CONTRACTS.ROUTER)]: ROUTER_SWAP_SELECTORS,
    [lower(CONTRACTS.AGGREGATOR)]: CONTRACT_SELECTORS[lower(CONTRACTS.AGGREGATOR)],
  },
  liquidity: {
    [lower(CONTRACTS.ROUTER)]: ROUTER_ADD_LIQUIDITY_SELECTORS,
  },
  farming: {
    [lower(CONTRACTS.FARMING)]: CONTRACT_SELECTORS[lower(CONTRACTS.FARMING)],
  },
  casino: {
    [lower(CONTRACTS.CASINO)]: CONTRACT_SELECTORS[lower(CONTRACTS.CASINO)],
  },
  domains: {
    [lower(CONTRACTS.DNS_CONTROLLER)]: CONTRACT_SELECTORS[lower(CONTRACTS.DNS_CONTROLLER)],
    [lower(CONTRACTS.DNS_RESOLVER)]: CONTRACT_SELECTORS[lower(CONTRACTS.DNS_RESOLVER)],
    [lower(CONTRACTS.DNS_BASE_REGISTRAR)]: CONTRACT_SELECTORS[lower(CONTRACTS.DNS_BASE_REGISTRAR)],
    [lower(CONTRACTS.DNS_REGISTRY)]: CONTRACT_SELECTORS[lower(CONTRACTS.DNS_REGISTRY)],
  },
};

export interface ExplorerTx {
  hash: string;
  from: string;
  to: string | null;
  input: string;
  timeStamp: string;
  isError: string;
  txreceipt_status: string;
}

export type OnchainProof =
  | { status: "verified"; txHash: string }
  | { status: "not-found" }
  | { status: "unavailable" };

const PAGE_SIZE = 100;
const MAX_PAGES = 3;
const REQUEST_TIMEOUT_MS = 8_000;
const TX_HASH_PATTERN = /^0x[0-9a-f]{64}$/;

export function utcDayStartSeconds(day: string) {
  return Math.floor(Date.parse(`${day}T00:00:00Z`) / 1000);
}

/** Exposes allowed contract+selector pairs (primarily for tests/audits). */
export function getTaskAllowedSelectors(taskKey: AirdropTaskKey): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(TASK_ALLOWED_SELECTORS[taskKey]).map(([addr, set]) => [addr, [...set]]),
  );
}

/** Checks whether a single explorer transaction satisfies an airdrop task. */
export function matchTaskTransaction(
  tx: ExplorerTx,
  walletLower: string,
  taskKey: AirdropTaskKey,
  dayStart: number,
  dayEnd: number,
  excludeTxHashes?: ReadonlySet<string>,
): string | null {
  const timestamp = Number(tx.timeStamp);
  if (!Number.isFinite(timestamp) || timestamp < dayStart || timestamp >= dayEnd) return null;

  const hash = typeof tx.hash === "string" ? lower(tx.hash) : "";
  if (!TX_HASH_PATTERN.test(hash)) return null;
  if (excludeTxHashes?.has(hash)) return null;

  const succeeded = tx.isError === "0" && tx.txreceipt_status !== "0";
  if (!succeeded || !tx.from || lower(tx.from) !== walletLower) return null;

  const to = tx.to ? lower(tx.to) : "";
  const allowedSelectors = TASK_ALLOWED_SELECTORS[taskKey][to];
  if (!allowedSelectors) return null;

  const selector = (tx.input ?? "").slice(0, 10).toLowerCase();
  return allowedSelectors.has(selector) ? hash : null;
}

async function fetchTransactions(wallet: string, page: number): Promise<ExplorerTx[]> {
  const url = new URL("/api", CHAIN_CONFIG.blockExplorer);
  url.search = new URLSearchParams({
    module: "account",
    action: "txlist",
    address: wallet,
    sort: "desc",
    page: String(page),
    offset: String(PAGE_SIZE),
  }).toString();

  const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`explorer responded ${response.status}`);
  const body = (await response.json()) as { message?: string; result?: unknown };
  if (Array.isArray(body.result)) return body.result as ExplorerTx[];
  // Blockscout answers "No transactions found" with an empty result for new wallets.
  if (typeof body.message === "string" && /no transactions/i.test(body.message)) return [];
  throw new Error("unexpected explorer response");
}

export type MultiTaskProof =
  | { status: "ok"; matches: Partial<Record<AirdropTaskKey, string>> }
  | { status: "unavailable" };

/**
 * Matches a list of explorer transactions against multiple tasks in one pass,
 * guaranteeing that each transaction hash is assigned to at most one task.
 */
export function findEligibleTaskTransactionsFromList(
  txs: readonly ExplorerTx[],
  walletLower: string,
  taskKeys: readonly AirdropTaskKey[],
  dayStart: number,
  dayEnd: number,
  excludeTxHashes?: ReadonlySet<string>,
): Partial<Record<AirdropTaskKey, string>> {
  const matches: Partial<Record<AirdropTaskKey, string>> = {};
  const remaining = new Set<AirdropTaskKey>(taskKeys);
  const used = new Set<string>(excludeTxHashes ?? []);

  for (const tx of txs) {
    if (remaining.size === 0) break;
    for (const taskKey of remaining) {
      const matchedHash = matchTaskTransaction(tx, walletLower, taskKey, dayStart, dayEnd, used);
      if (matchedHash) {
        matches[taskKey] = matchedHash;
        used.add(matchedHash);
        remaining.delete(taskKey);
        break;
      }
    }
  }

  return matches;
}

/**
 * Scans the wallet's transactions for the UTC day in a single Blockscout pass
 * to detect every unclaimed task that already has an eligible on-chain proof.
 */
export async function findAllTaskTransactions(
  wallet: string,
  taskKeys: readonly AirdropTaskKey[],
  day: string,
  excludeTxHashes?: ReadonlySet<string>,
): Promise<MultiTaskProof> {
  if (taskKeys.length === 0) return { status: "ok", matches: {} };

  const walletLower = lower(wallet);
  const dayStart = utcDayStartSeconds(day);
  const dayEnd = dayStart + 86_400;
  const matches: Partial<Record<AirdropTaskKey, string>> = {};
  const remaining = new Set<AirdropTaskKey>(taskKeys);
  const used = new Set<string>(excludeTxHashes ?? []);

  try {
    for (let page = 1; page <= MAX_PAGES && remaining.size > 0; page += 1) {
      const txs = await fetchTransactions(walletLower, page);
      let sawOlderThanDay = false;
      for (const tx of txs) {
        const timestamp = Number(tx.timeStamp);
        if (timestamp >= dayEnd) continue;
        if (timestamp < dayStart) {
          sawOlderThanDay = true;
          break;
        }
        for (const taskKey of remaining) {
          const matchedHash = matchTaskTransaction(
            tx,
            walletLower,
            taskKey,
            dayStart,
            dayEnd,
            used,
          );
          if (matchedHash) {
            matches[taskKey] = matchedHash;
            used.add(matchedHash);
            remaining.delete(taskKey);
            break;
          }
        }
        if (remaining.size === 0) break;
      }
      if (sawOlderThanDay || txs.length < PAGE_SIZE) break;
    }
    return { status: "ok", matches };
  } catch (error) {
    console.error(
      "[airdrop] eligibility scan failed:",
      error instanceof Error ? error.message : error,
    );
    return { status: "unavailable" };
  }
}

export async function findTaskTransaction(
  wallet: string,
  taskKey: AirdropTaskKey,
  day: string,
  excludeTxHashes?: ReadonlySet<string>,
): Promise<OnchainProof> {
  const result = await findAllTaskTransactions(wallet, [taskKey], day, excludeTxHashes);
  if (result.status === "unavailable") return { status: "unavailable" };
  const txHash = result.matches[taskKey];
  return txHash ? { status: "verified", txHash } : { status: "not-found" };
}
