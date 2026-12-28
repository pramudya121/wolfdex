import { ethers } from "ethers";
import { createFileRoute } from "@tanstack/react-router";
import {
  isSameOriginRequest,
  MAX_WATCHLIST_TOKENS,
  readBoundedText,
  WATCHLIST_RESOURCE,
} from "@/lib/launchpad/community";
import { verifyWalletAuthorization } from "@/lib/walletAuthorization";

const MAX_BODY_BYTES = 4_096;

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function readWatchlist(request: Request) {
  const url = new URL(request.url);
  const wallet = url.searchParams.get("wallet");
  const token = url.searchParams.get("token");

  if (wallet) {
    if (!ethers.utils.isAddress(wallet)) {
      return json(400, { error: "A valid wallet address is required." });
    }
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data, error } = await supabaseAdmin
        .from("launchpad_watchlists")
        .select("token_address")
        .eq("wallet_address", wallet.toLowerCase())
        .order("created_at", { ascending: false })
        .limit(MAX_WATCHLIST_TOKENS);
      if (error) throw error;
      return json(200, {
        tokens: (data ?? []).map((row) => row.token_address.toLowerCase()),
      });
    } catch {
      return json(503, { error: "Could not load your watchlist right now." });
    }
  }

  if (token) {
    if (!ethers.utils.isAddress(token)) {
      return json(400, { error: "A valid token address is required." });
    }
    const tokenLower = token.toLowerCase();
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { count, error } = await supabaseAdmin
        .from("launchpad_watchlists")
        .select("token_address", { count: "exact", head: true })
        .eq("token_address", tokenLower);
      if (error) throw error;
      return json(200, { token: tokenLower, count: count ?? 0 });
    } catch {
      return json(503, { error: "Could not load watchlist count right now." });
    }
  }

  return json(400, { error: "Provide a wallet or token address." });
}

async function updateWatchlist(request: Request) {
  if (!isSameOriginRequest(request)) {
    return json(403, { error: "A same-origin request is required." });
  }
  const bodyText = await readBoundedText(request, MAX_BODY_BYTES);
  if (bodyText === null) return json(413, { error: "Request is too large." });

  let body: { token?: unknown; watched?: unknown; authorization?: unknown };
  try {
    body = JSON.parse(bodyText) as typeof body;
  } catch {
    return json(400, { error: "Invalid request body." });
  }

  if (typeof body.token !== "string" || !ethers.utils.isAddress(body.token)) {
    return json(400, { error: "A valid token address is required." });
  }
  if (typeof body.watched !== "boolean") {
    return json(400, { error: "Watchlist state must be a boolean." });
  }

  const signer = verifyWalletAuthorization(
    body.authorization,
    "launchpad-watchlist",
    new URL(request.url).origin,
    WATCHLIST_RESOURCE,
  );
  if (!signer) {
    return json(401, { error: "Sign in with your wallet to save watchlist changes." });
  }

  const walletLower = signer.toLowerCase();
  const tokenLower = body.token.toLowerCase();

  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (body.watched) {
      const { count, error: countError } = await supabaseAdmin
        .from("launchpad_watchlists")
        .select("token_address", { count: "exact", head: true })
        .eq("wallet_address", walletLower);
      if (countError) throw countError;
      if ((count ?? 0) >= MAX_WATCHLIST_TOKENS) {
        return json(409, { error: `Watchlist is limited to ${MAX_WATCHLIST_TOKENS} tokens.` });
      }
      const { error } = await supabaseAdmin.from("launchpad_watchlists").upsert(
        {
          wallet_address: walletLower,
          token_address: tokenLower,
        },
        { onConflict: "wallet_address,token_address", ignoreDuplicates: true },
      );
      if (error) throw error;
    } else {
      const { error } = await supabaseAdmin
        .from("launchpad_watchlists")
        .delete()
        .eq("wallet_address", walletLower)
        .eq("token_address", tokenLower);
      if (error) throw error;
    }

    return json(200, { token: tokenLower, watched: body.watched });
  } catch {
    return json(503, { error: "Could not update your watchlist. Please retry." });
  }
}

export const Route = createFileRoute("/api/public/launchpad-watchlist")({
  server: {
    handlers: {
      GET: ({ request }: { request: Request }) => readWatchlist(request),
      POST: ({ request }: { request: Request }) => updateWatchlist(request),
    },
  },
  // The TanStack route generator does not type API-only file routes yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
} as any);
