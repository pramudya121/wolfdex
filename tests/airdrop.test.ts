import { describe, expect, it } from "bun:test";
import { ethers } from "ethers";
import {
  AGGREGATOR_ABI,
  CASINO_ABI,
  DNS_BASE_REGISTRAR_ABI,
  DNS_CONTROLLER_ABI,
  FARMING_ABI,
  ROUTER_ABI,
} from "../src/config/abis";
import { CONTRACTS } from "../src/config/contracts";
import {
  AIRDROP_DAILY_POINTS,
  AIRDROP_TASKS,
  buildRecentUtcDays,
  explorerTxUrl,
  isAirdropTaskKey,
} from "../src/lib/airdrop";
import { AIRDROP_CLAIM_RESOURCE, airdropClaimInputSchema } from "../src/lib/airdrop.functions";
import {
  findEligibleTaskTransactionsFromList,
  matchTaskTransaction,
  utcDayStartSeconds,
  type ExplorerTx,
} from "../src/lib/airdropOnchain";
import {
  createWalletAuthorization,
  verifyWalletAuthorization,
} from "../src/lib/walletAuthorization";

const DAY = "2026-12-29";
const DAY_START = utcDayStartSeconds(DAY);
const DAY_END = DAY_START + 86_400;
const WALLET = "0x1111111111111111111111111111111111111111";
const TX_HASH = `0x${"a".repeat(64)}`;

function selector(abi: string[], name: string): string {
  return new ethers.utils.Interface(abi).getSighash(name);
}

function makeTx(overrides: Partial<ExplorerTx>): ExplorerTx {
  return {
    hash: TX_HASH,
    from: WALLET,
    to: CONTRACTS.ROUTER,
    input: `${selector(ROUTER_ABI, "swapExactETHForTokens")}${"0".repeat(64)}`,
    timeStamp: String(DAY_START + 120),
    isError: "0",
    txreceipt_status: "1",
    ...overrides,
  };
}

describe("airdrop config helpers", () => {
  it("keeps daily points equal to the sum of all tasks", () => {
    const sum = AIRDROP_TASKS.reduce((acc, task) => acc + task.points, 0);
    expect(AIRDROP_DAILY_POINTS).toBe(sum);
    expect(isAirdropTaskKey("swap")).toBe(true);
    expect(isAirdropTaskKey("domains")).toBe(true);
    expect(isAirdropTaskKey("unknown")).toBe(false);
  });

  it("builds recent UTC day keys oldest-first and formats explorer links", () => {
    expect(buildRecentUtcDays(3, "2026-12-29")).toEqual(["2026-12-27", "2026-12-28", "2026-12-29"]);
    expect(explorerTxUrl(TX_HASH)).toContain(`/tx/${TX_HASH}`);
  });
});

describe("airdrop authorization schema", () => {
  it("accepts WalletAuthorization output without a purpose field", async () => {
    const signer = ethers.Wallet.createRandom();
    const origin = "https://wolfdex.example";
    const authorization = await createWalletAuthorization(
      signer,
      signer.address,
      "airdrop-claim",
      origin,
      AIRDROP_CLAIM_RESOURCE,
    );

    expect("purpose" in authorization).toBe(false);

    const parsed = airdropClaimInputSchema.parse({
      taskKey: "swap",
      authorization,
    });
    expect(parsed.taskKey).toBe("swap");
    expect(
      verifyWalletAuthorization(
        parsed.authorization,
        "airdrop-claim",
        origin,
        AIRDROP_CLAIM_RESOURCE,
      ),
    ).toBe(signer.address);
    expect(
      verifyWalletAuthorization(
        parsed.authorization,
        "airdrop-claim",
        "https://evil.example",
        AIRDROP_CLAIM_RESOURCE,
      ),
    ).toBeNull();
  });
});

describe("airdrop on-chain verification", () => {
  it("accepts valid user transactions for each task", () => {
    expect(matchTaskTransaction(makeTx({}), WALLET, "swap", DAY_START, DAY_END)).toBe(TX_HASH);

    expect(
      matchTaskTransaction(
        makeTx({
          to: CONTRACTS.AGGREGATOR,
          input: selector(AGGREGATOR_ABI, "executeSwap"),
        }),
        WALLET,
        "swap",
        DAY_START,
        DAY_END,
      ),
    ).toBe(TX_HASH);

    expect(
      matchTaskTransaction(
        makeTx({
          to: CONTRACTS.ROUTER,
          input: selector(ROUTER_ABI, "addLiquidityETH"),
        }),
        WALLET,
        "liquidity",
        DAY_START,
        DAY_END,
      ),
    ).toBe(TX_HASH);

    expect(
      matchTaskTransaction(
        makeTx({
          to: CONTRACTS.FARMING,
          input: selector(FARMING_ABI, "deposit"),
        }),
        WALLET,
        "farming",
        DAY_START,
        DAY_END,
      ),
    ).toBe(TX_HASH);

    expect(
      matchTaskTransaction(
        makeTx({
          to: CONTRACTS.CASINO,
          input: selector(CASINO_ABI, "playCoinflip"),
        }),
        WALLET,
        "casino",
        DAY_START,
        DAY_END,
      ),
    ).toBe(TX_HASH);

    expect(
      matchTaskTransaction(
        makeTx({
          to: CONTRACTS.DNS_CONTROLLER,
          input: selector(DNS_CONTROLLER_ABI, "register"),
        }),
        WALLET,
        "domains",
        DAY_START,
        DAY_END,
      ),
    ).toBe(TX_HASH);
  });

  it("rejects admin calls, cross-task selectors, failed txs, wrong day, and reused hashes", () => {
    // Admin calls must never count as user tasks.
    expect(
      matchTaskTransaction(
        makeTx({
          to: CONTRACTS.AGGREGATOR,
          input: selector(AGGREGATOR_ABI, "updateRouterWhitelist"),
        }),
        WALLET,
        "swap",
        DAY_START,
        DAY_END,
      ),
    ).toBeNull();
    expect(
      matchTaskTransaction(
        makeTx({
          to: CONTRACTS.FARMING,
          input: selector(FARMING_ABI, "addPool"),
        }),
        WALLET,
        "farming",
        DAY_START,
        DAY_END,
      ),
    ).toBeNull();
    expect(
      matchTaskTransaction(
        makeTx({
          to: CONTRACTS.CASINO,
          input: selector(CASINO_ABI, "setMinBet"),
        }),
        WALLET,
        "casino",
        DAY_START,
        DAY_END,
      ),
    ).toBeNull();
    expect(
      matchTaskTransaction(
        makeTx({
          to: CONTRACTS.DNS_CONTROLLER,
          input: selector(DNS_CONTROLLER_ABI, "withdraw"),
        }),
        WALLET,
        "domains",
        DAY_START,
        DAY_END,
      ),
    ).toBeNull();
    expect(
      matchTaskTransaction(
        makeTx({
          to: CONTRACTS.DNS_BASE_REGISTRAR,
          input: selector(DNS_BASE_REGISTRAR_ABI, "mint"),
        }),
        WALLET,
        "domains",
        DAY_START,
        DAY_END,
      ),
    ).toBeNull();

    // Swap selector cannot claim liquidity and vice versa.
    expect(matchTaskTransaction(makeTx({}), WALLET, "liquidity", DAY_START, DAY_END)).toBeNull();
    expect(
      matchTaskTransaction(
        makeTx({ input: selector(ROUTER_ABI, "addLiquidity") }),
        WALLET,
        "swap",
        DAY_START,
        DAY_END,
      ),
    ).toBeNull();

    // Reverted tx, wrong sender, out-of-day timestamp, excluded hash.
    expect(
      matchTaskTransaction(makeTx({ isError: "1" }), WALLET, "swap", DAY_START, DAY_END),
    ).toBeNull();
    expect(
      matchTaskTransaction(makeTx({ txreceipt_status: "0" }), WALLET, "swap", DAY_START, DAY_END),
    ).toBeNull();
    expect(
      matchTaskTransaction(
        makeTx({ from: "0x2222222222222222222222222222222222222222" }),
        WALLET,
        "swap",
        DAY_START,
        DAY_END,
      ),
    ).toBeNull();
    expect(
      matchTaskTransaction(
        makeTx({ timeStamp: String(DAY_START - 1) }),
        WALLET,
        "swap",
        DAY_START,
        DAY_END,
      ),
    ).toBeNull();
    expect(
      matchTaskTransaction(makeTx({}), WALLET, "swap", DAY_START, DAY_END, new Set([TX_HASH])),
    ).toBeNull();
  });

  it("matches multiple unclaimed tasks in a single pass without reusing hashes", () => {
    const swapHash = `0x${"1".repeat(64)}`;
    const swapHash2 = `0x${"2".repeat(64)}`;
    const liqHash = `0x${"3".repeat(64)}`;
    const farmHash = `0x${"4".repeat(64)}`;
    const adminHash = `0x${"5".repeat(64)}`;

    const txs: ExplorerTx[] = [
      makeTx({ hash: swapHash }),
      makeTx({ hash: swapHash2 }),
      makeTx({
        hash: adminHash,
        to: CONTRACTS.CASINO,
        input: selector(CASINO_ABI, "setMinBet"),
      }),
      makeTx({
        hash: liqHash,
        to: CONTRACTS.ROUTER,
        input: selector(ROUTER_ABI, "addLiquidityETH"),
      }),
      makeTx({
        hash: farmHash,
        to: CONTRACTS.FARMING,
        input: selector(FARMING_ABI, "deposit"),
      }),
    ];

    const matches = findEligibleTaskTransactionsFromList(
      txs,
      WALLET,
      ["swap", "liquidity", "farming", "casino"],
      DAY_START,
      DAY_END,
      new Set([swapHash]),
    );

    expect(matches).toEqual({
      swap: swapHash2,
      liquidity: liqHash,
      farming: farmHash,
    });
  });
});
