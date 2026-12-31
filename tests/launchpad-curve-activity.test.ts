import { afterEach, describe, expect, it, mock } from "bun:test";
import { fetchCachedTrades } from "../src/hooks/useCurveActivity";

const token = "0x1111111111111111111111111111111111111111";
const curve = "0x2222222222222222222222222222222222222222";
const key: Parameters<typeof fetchCachedTrades>[0] = ["test", curve, token, 1];
const originalFetch = globalThis.fetch;

// The API returns newest first.
const row = (block: number) => ({
  transaction_hash: `0x${block.toString(16).padStart(64, "0")}`,
  log_index: 0,
  block_number: block,
  block_timestamp: block,
  side: "buy",
  account_address: token,
  eth_wei: "1",
  eth_refunded_wei: "0",
  token_amount: "1",
  price_wei: "1",
});
const firstPage = Array.from({ length: 1_000 }, (_, index) => row(1_001 - index));

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("cached curve trades", () => {
  it("publishes the newest page before older history has arrived", async () => {
    let release!: (response: Response) => void;
    const olderPage = new Promise<Response>((resolve) => (release = resolve));
    globalThis.fetch = mock(async (input: string | URL | Request) =>
      String(input).endsWith("offset=0")
        ? Response.json({ trades: firstPage, totalCount: 1_001 })
        : olderPage,
    ) as unknown as typeof fetch;

    let publish!: (blocks: number[]) => void;
    const published = new Promise<number[]>((resolve) => (publish = resolve));
    const full = fetchCachedTrades(key, undefined, (trades) =>
      publish(trades.map((trade) => trade.blockNumber)),
    );

    const blocks = await published;
    expect(blocks).toHaveLength(1_000);
    expect([blocks[0], blocks.at(-1)]).toEqual([2, 1_001]);

    release(Response.json({ trades: [row(1)], totalCount: 1_001 }));
    const trades = await full;
    expect(trades).toHaveLength(1_001);
    expect(trades[0].blockNumber).toBe(1);
  });

  it("skips the preview when one page holds the whole history", async () => {
    globalThis.fetch = mock(async () =>
      Response.json({ trades: [row(1)], totalCount: 1 }),
    ) as unknown as typeof fetch;
    const onFirstPage = mock(() => {});

    expect(await fetchCachedTrades(key, undefined, onFirstPage)).toHaveLength(1);
    expect(onFirstPage).not.toHaveBeenCalled();
  });
});
