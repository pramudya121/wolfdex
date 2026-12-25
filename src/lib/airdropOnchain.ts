import { CHAIN_CONFIG, CONTRACTS } from "@/config/contracts";
import type { AirdropTaskKey } from "@/lib/airdrop";

/**
 * Server-side proof that a wallet actually did an airdrop task today. Each task
 * needs a successful transaction, sent by the wallet itself during the current
 * UTC day, to the contract (and for the router, the function) behind it.
 */

const ROUTER_SWAP_SELECTORS = new Set([
  "0x38ed1739", // swapExactTokensForTokens
  "0x8803dbee", // swapTokensForExactTokens
  "0x7ff36ab5", // swapExactETHForTokens
  "0x4a25d94a", // swapTokensForExactETH
  "0x18cbafe5", // swapExactTokensForETH
  "0xfb3bdb41", // swapETHForExactTokens
  "0x5c11d795", // swapExactTokensForTokensSupportingFeeOnTransferTokens
  "0xb6f9de95", // swapExactETHForTokensSupportingFeeOnTransferTokens
  "0x791ac947", // swapExactTokensForETHSupportingFeeOnTransferTokens
]);

const ROUTER_ADD_LIQUIDITY_SELECTORS = new Set([
  "0xe8e33700", // addLiquidity
  "0xf305d719", // addLiquidityETH
]);

const lower = (address: string) => address.toLowerCase();
const ROUTER = lower(CONTRACTS.ROUTER);

interface TaskRule {
  contracts: Set<string>;
  matches?: (tx: { to: string; selector: string }) => boolean;
}

const TASK_RULES: Record<AirdropTaskKey, TaskRule> = {
  swap: {
    contracts: new Set([ROUTER, lower(CONTRACTS.AGGREGATOR)]),
    matches: ({ to, selector }) => to !== ROUTER || ROUTER_SWAP_SELECTORS.has(selector),
  },
  liquidity: {
    contracts: new Set([ROUTER]),
    matches: ({ selector }) => ROUTER_ADD_LIQUIDITY_SELECTORS.has(selector),
  },
  farming: { contracts: new Set([lower(CONTRACTS.FARMING)]) },
  casino: { contracts: new Set([lower(CONTRACTS.CASINO)]) },
  domains: {
    contracts: new Set(
      [
        CONTRACTS.DNS_CONTROLLER,
        CONTRACTS.DNS_RESOLVER,
        CONTRACTS.DNS_BASE_REGISTRAR,
        CONTRACTS.DNS_REGISTRY,
      ].map(lower),
    ),
  },
};

interface ExplorerTx {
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

function utcDayStartSeconds(day: string) {
  return Math.floor(Date.parse(`${day}T00:00:00Z`) / 1000);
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

export async function findTaskTransaction(
  wallet: string,
  taskKey: AirdropTaskKey,
  day: string,
): Promise<OnchainProof> {
  const rule = TASK_RULES[taskKey];
  const walletLower = lower(wallet);
  const dayStart = utcDayStartSeconds(day);
  const dayEnd = dayStart + 86_400;

  try {
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const txs = await fetchTransactions(walletLower, page);
      for (const tx of txs) {
        const timestamp = Number(tx.timeStamp);
        if (timestamp >= dayEnd) continue;
        if (timestamp < dayStart) return { status: "not-found" };

        const to = tx.to ? lower(tx.to) : "";
        const succeeded = tx.isError === "0" && tx.txreceipt_status !== "0";
        if (!succeeded || lower(tx.from) !== walletLower || !rule.contracts.has(to)) continue;

        const selector = (tx.input ?? "").slice(0, 10).toLowerCase();
        if (rule.matches && !rule.matches({ to, selector })) continue;
        return { status: "verified", txHash: lower(tx.hash) };
      }
      if (txs.length < PAGE_SIZE) break;
    }
    return { status: "not-found" };
  } catch (error) {
    console.error(
      "[airdrop] on-chain verification failed:",
      error instanceof Error ? error.message : error,
    );
    return { status: "unavailable" };
  }
}
