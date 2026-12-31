import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { ethers } from "ethers";
import { CHAIN_CONFIG } from "../src/config/contracts";

const token = "0x1111111111111111111111111111111111111111";
const curve = "0x2222222222222222222222222222222222222222";
const origin = "https://wolfdex.example";
const endpoint = `${origin}/api/public/launchpad-trades`;
const amounts = {
  eth_wei: "123456789012345678901234567890",
  eth_refunded_wei: "98765432109876543210987654321",
  token_amount: "777777777777777777777777777777",
  price_wei: "111111111111111111111111111111",
};

// Capture the PostgREST query rather than imitating its SQL execution. Casts are
// asserted explicitly because a JavaScript mock cannot verify PostgreSQL precision.
type Query = {
  table: string;
  select: string;
  options?: unknown;
  filters: Array<[string, string, unknown]>;
  orders: Array<[string, unknown]>;
  range?: [number, number];
  limit?: number;
};
let queries: Query[] = [];
let result: { data: unknown[] | null; error: unknown; count: number | null };
let handlers: {
  GET: (args: { request: Request }) => Promise<Response>;
  POST: (args: { request: Request }) => Promise<Response>;
};
let originalChain: typeof import("../src/lib/launchpad/chain");
let originalAdmin: typeof import("../src/integrations/supabase/client.server");
const originalFetch = globalThis.fetch;
const globals = globalThis as unknown as { ethers?: typeof ethers };
const originalEthers = globals.ethers;

function queryBuilder(table: string) {
  const query: Query = { table, select: "", filters: [], orders: [] };
  queries.push(query);
  const builder = {
    select(columns: string, options?: unknown) {
      query.select = columns;
      query.options = options;
      return builder;
    },
    eq(column: string, value: unknown) {
      query.filters.push(["eq", column, value]);
      return builder;
    },
    in(column: string, value: unknown) {
      query.filters.push(["in", column, value]);
      return builder;
    },
    gte(column: string, value: unknown) {
      query.filters.push(["gte", column, value]);
      return builder;
    },
    order(column: string, options: unknown) {
      query.orders.push([column, options]);
      return builder;
    },
    range(start: number, end: number) {
      query.range = [start, end];
      return Promise.resolve(result);
    },
    limit(value: number) {
      query.limit = value;
      return Promise.resolve(result);
    },
  };
  return builder;
}

function get(params: Record<string, string>) {
  return handlers.GET({ request: new Request(`${endpoint}?${new URLSearchParams(params)}`) });
}
function sync(body: Record<string, unknown>) {
  return handlers.POST({
    request: new Request(endpoint, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ token, sync: true, ...body }),
    }),
  });
}
function expectAmountCasts(select: string) {
  const columns = select.split(",").map((column) => column.trim());
  for (const name of Object.keys(amounts)) expect(columns).toContain(`${name}::text`);
}

beforeAll(async () => {
  // Vite supplies this auto-import in the app; Bun loads the route directly.
  globals.ethers = ethers;
  originalChain = await import("../src/lib/launchpad/chain");
  originalAdmin = await import("../src/integrations/supabase/client.server");
  mock.module("../src/lib/launchpad/chain", () => ({
    ...originalChain,
    factoryAt: () => ({ getTokenInfo: async () => ({ curve }) }),
  }));
  mock.module("../src/integrations/supabase/client.server", () => ({
    supabaseAdmin: { from: queryBuilder },
  }));
  const { Route } = await import("../src/routes/api/public/launchpad-trades");
  handlers = (Route.options as unknown as { server: { handlers: typeof handlers } }).server
    .handlers;
});

afterAll(() => {
  mock.module("../src/lib/launchpad/chain", () => originalChain);
  mock.module("../src/integrations/supabase/client.server", () => originalAdmin);
  globalThis.fetch = originalFetch;
  if (originalEthers === undefined) delete globals.ethers;
  else globals.ethers = originalEthers;
});

beforeEach(() => {
  queries = [];
  result = { data: [], error: null, count: 0 };
  globalThis.fetch = mock(async () => {
    throw new Error("Unexpected network request");
  }) as typeof fetch;
});

describe("launchpad trade API", () => {
  it("selects precise amount strings and requests a stable page with an exact count", async () => {
    const trade = {
      transaction_hash: `0x${"a".repeat(64)}`,
      log_index: 2,
      block_number: 123,
      ...amounts,
    };
    result = { data: [trade], error: null, count: 17 };
    const response = await get({ token, offset: "5", limit: "3" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ trades: [trade], totalCount: 17 });
    expect(queries).toHaveLength(1);
    const query = queries[0];
    expect(query.table).toBe("launchpad_curve_trades");
    expectAmountCasts(query.select);
    expect(query.options).toEqual({ count: "exact" });
    expect(query.filters).toEqual([
      ["eq", "chain_id", CHAIN_CONFIG.chainId],
      ["eq", "curve_address", curve],
    ]);
    expect(query.orders).toEqual([
      ["block_number", { ascending: false }],
      ["log_index", { ascending: false }],
    ]);
    expect(query.range).toEqual([5, 7]);

    const nextTrade = { ...trade, log_index: 1 };
    result = { data: [nextTrade], error: null, count: 17 };
    const nextPage = await get({ token, offset: "8", limit: "3" });
    expect(nextPage.status).toBe(200);
    expect(await nextPage.json()).toEqual({ trades: [nextTrade], totalCount: 17 });
    expect(queries[1].range).toEqual([8, 10]);
    expect(queries[1].orders).toEqual(query.orders);
  });

  it("defaults and clamps page sizes and rejects invalid offsets before querying", async () => {
    for (const [limit, range] of [
      [undefined, [0, 499]],
      ["9999", [0, 999]],
      ["0", [0, 0]],
      ["2.9", [0, 1]],
      ["Infinity", [0, 499]],
    ] as const) {
      queries = [];
      const response = await get({ token, ...(limit === undefined ? {} : { limit }) });
      expect(response.status).toBe(200);
      expect(queries[0].range).toEqual(range);
    }
    for (const offset of ["-1", "1.5", "1e2", "2147482648", "9007199254740992"]) {
      queries = [];
      expect((await get({ token, offset })).status).toBe(400);
      expect(queries).toHaveLength(0);
    }
    expect((await get({ token, offset: "2147482647", limit: "1000" })).status).toBe(200);
    expect(queries[0].range).toEqual([2147482647, 2147483646]);
  });

  it("does not claim a successful page when the count or query is unavailable", async () => {
    result = { data: [], error: null, count: null };
    expect((await get({ token })).status).toBe(503);
    result = { data: null, error: new Error("database unavailable"), count: null };
    expect((await get({ token })).status).toBe(503);
  });

  it("casts summary prices to text and preserves the first price", async () => {
    result = {
      data: [
        { token_address: token, price_wei: amounts.price_wei },
        { token_address: token, price_wei: "2" },
      ],
      error: null,
      count: null,
    };
    const response = await get({ summary: "1", tokens: token });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      windows: { [token]: { trades24h: 2, firstPriceWei: amounts.price_wei } },
    });
    expect(queries[0].select.split(",").map((column) => column.trim())).toContain(
      "price_wei::text",
    );
    expect(queries[0].orders).toEqual([
      ["block_number", { ascending: true }],
      ["log_index", { ascending: true }],
    ]);
  });

  it("continues explorer sync from the returned cursor and stops when history ends", async () => {
    const requested: URL[] = [];
    globalThis.fetch = mock(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      requested.push(url);
      const page = requested.length;
      return Response.json({
        items: [],
        next_page_params: page <= 10 ? { block_number: 100 - page, marker: `page ${page}` } : null,
      });
    }) as typeof fetch;
    result = { data: [{ ...amounts }], error: null, count: null };
    const first = await sync({});
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    expect(firstBody).toEqual({
      indexed: 0,
      historyComplete: false,
      nextCursor: { block_number: 90, marker: "page 10" },
      trades: [{ ...amounts }],
    });
    expect(requested).toHaveLength(10);
    expect(requested[0].search).toBe("");
    expect(requested[1].searchParams.get("block_number")).toBe("99");
    expect(requested[1].searchParams.get("marker")).toBe("page 1");
    expectAmountCasts(queries[0].select);

    const second = await sync({ nextCursor: firstBody.nextCursor });
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({
      indexed: 0,
      historyComplete: true,
      nextCursor: null,
      trades: [{ ...amounts }],
    });
    expect(requested).toHaveLength(11);
    expect(requested[10].searchParams.get("block_number")).toBe("90");
    expect(requested[10].searchParams.get("marker")).toBe("page 10");
    expectAmountCasts(queries[1].select);
  });

  it("rejects invalid continuation cursors without fetching the explorer", async () => {
    const fetchMock = mock(() => {
      throw new Error("unexpected explorer request");
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    for (const nextCursor of [
      {},
      [],
      { block_number: Number.MAX_SAFE_INTEGER + 1 },
      { "bad-key": 1 },
      { key: {} },
    ]) {
      expect((await sync({ nextCursor })).status).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(queries).toHaveLength(0);
  });
});
