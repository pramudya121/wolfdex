import { ethers } from "ethers";
import { createFileRoute } from "@tanstack/react-router";
import { CHAIN_CONFIG } from "@/config/contracts";
import { factoryAt } from "@/lib/launchpad/chain";
import { getReadProvider } from "@/lib/rpc";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const CHAIN_ID = CHAIN_CONFIG.chainId;
const MAX_BODY_BYTES = 2_048;
const db = supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
const curveInterface = new ethers.utils.Interface([
  "event Bought(address indexed buyer, uint256 ethIn, uint256 ethRefunded, uint256 tokensOut, uint256 price, uint256 progress)",
  "event Sold(address indexed seller, uint256 tokensIn, uint256 ethOut, uint256 price)",
]);

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function validOrigin(request: Request) {
  const value = request.headers.get("origin");
  if (!value) return false;
  try {
    const origin = new URL(value);
    return origin.origin === value && origin.origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

async function readBody(request: Request) {
  const declaredSize = request.headers.get("content-length");
  if (declaredSize && (!/^\d+$/.test(declaredSize) || Number(declaredSize) > MAX_BODY_BYTES))
    return null;
  const text = await request.text();
  return text.length <= MAX_BODY_BYTES ? text : null;
}

async function getCurveForToken(token: string) {
  const info = await factoryAt().getTokenInfo(token);
  const curve = String(info.curve ?? info[0] ?? "");
  if (!ethers.utils.isAddress(curve) || curve === ethers.constants.AddressZero) return null;
  return ethers.utils.getAddress(curve);
}

async function readTrades(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? "";
  if (!ethers.utils.isAddress(token))
    return json(400, { error: "A valid token address is required." });
  try {
    const curve = await getCurveForToken(ethers.utils.getAddress(token));
    if (!curve) return json(404, { error: "Token is not registered with the launchpad factory." });
    const { data, error } = await db
      .from("launchpad_curve_trades")
      .select(
        "transaction_hash, log_index, block_number, block_timestamp, side, account_address, eth_wei, token_amount, price_wei",
      )
      .eq("chain_id", CHAIN_ID)
      .eq("curve_address", curve.toLowerCase())
      .order("block_number", { ascending: false })
      .order("log_index", { ascending: false })
      .limit(50);
    if (error) throw error;
    return json(200, { trades: data ?? [] });
  } catch {
    return json(503, { error: "Could not read launchpad trades." });
  }
}

async function indexTransaction(request: Request) {
  if (!validOrigin(request)) return json(403, { error: "A same-origin request is required." });
  const bodyText = await readBody(request);
  if (bodyText === null) return json(413, { error: "Request is too large." });
  let body: { transactionHash?: unknown; token?: unknown };
  try {
    body = JSON.parse(bodyText) as typeof body;
  } catch {
    return json(400, { error: "Invalid request body." });
  }
  if (
    typeof body.transactionHash !== "string" ||
    !/^0x[0-9a-f]{64}$/i.test(body.transactionHash) ||
    typeof body.token !== "string" ||
    !ethers.utils.isAddress(body.token)
  )
    return json(400, { error: "A valid transaction hash and token address are required." });

  try {
    const token = ethers.utils.getAddress(body.token);
    const curve = await getCurveForToken(token);
    if (!curve) return json(404, { error: "Token is not registered with the launchpad factory." });
    const provider = getReadProvider();
    const receipt = await provider.getTransactionReceipt(body.transactionHash);
    if (!receipt) return json(404, { error: "Trade transaction was not found." });
    if (receipt.status !== 1) return json(422, { error: "Trade transaction did not succeed." });
    if (receipt.to?.toLowerCase() !== curve.toLowerCase()) {
      return json(422, { error: "Transaction was not sent to the verified bonding curve." });
    }
    const block = await provider.getBlock(receipt.blockNumber);
    if (!block || !/^0x[0-9a-f]{64}$/i.test(block.hash)) {
      return json(503, { error: "Could not verify the trade block." });
    }

    const rows = receipt.logs.flatMap((log) => {
      if (log.address.toLowerCase() !== curve.toLowerCase()) return [];
      try {
        const parsed = curveInterface.parseLog(log);
        const values = parsed.args;
        if (parsed.name === "Bought") {
          const ethSpent = (values.ethIn as ethers.BigNumber).sub(
            values.ethRefunded as ethers.BigNumber,
          );
          const tokenAmount = values.tokensOut as ethers.BigNumber;
          if (ethSpent.lte(0) || tokenAmount.lte(0)) return [];
          return [
            {
              chain_id: CHAIN_ID,
              curve_address: curve.toLowerCase(),
              token_address: token.toLowerCase(),
              transaction_hash: receipt.transactionHash.toLowerCase(),
              log_index: log.logIndex,
              block_number: receipt.blockNumber,
              block_hash: block.hash.toLowerCase(),
              block_timestamp: block.timestamp,
              side: "buy",
              account_address: String(values.buyer).toLowerCase(),
              eth_wei: ethSpent.toString(),
              token_amount: tokenAmount.toString(),
              price_wei: String(values.price),
            },
          ];
        }
        if (parsed.name === "Sold") {
          const tokenAmount = values.tokensIn as ethers.BigNumber;
          const ethOut = values.ethOut as ethers.BigNumber;
          if (ethOut.lte(0) || tokenAmount.lte(0)) return [];
          return [
            {
              chain_id: CHAIN_ID,
              curve_address: curve.toLowerCase(),
              token_address: token.toLowerCase(),
              transaction_hash: receipt.transactionHash.toLowerCase(),
              log_index: log.logIndex,
              block_number: receipt.blockNumber,
              block_hash: block.hash.toLowerCase(),
              block_timestamp: block.timestamp,
              side: "sell",
              account_address: String(values.seller).toLowerCase(),
              eth_wei: ethOut.toString(),
              token_amount: tokenAmount.toString(),
              price_wei: String(values.price),
            },
          ];
        }
      } catch {
        return [];
      }
      return [];
    });
    if (rows.length === 0)
      return json(422, { error: "Transaction contains no verified bonding-curve trade event." });
    const { error } = await db.from("launchpad_curve_trades").upsert(rows, {
      onConflict: "chain_id,transaction_hash,log_index",
      ignoreDuplicates: true,
    });
    if (error) throw error;
    return json(200, { indexed: rows.length });
  } catch {
    return json(503, { error: "Could not verify or store this bonding-curve trade." });
  }
}

export const Route = createFileRoute("/api/public/launchpad-trades")({
  server: {
    handlers: {
      GET: ({ request }: { request: Request }) => readTrades(request),
      POST: ({ request }: { request: Request }) => indexTransaction(request),
    },
  },
  // The TanStack route generator does not type API-only file routes yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
} as any);
