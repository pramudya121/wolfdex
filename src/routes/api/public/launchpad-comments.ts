import { ethers } from "ethers";
import { createFileRoute } from "@tanstack/react-router";
import { CHAIN_CONFIG } from "@/config/contracts";
import { factoryAt } from "@/lib/launchpad/chain";
import {
  COMMENT_COOLDOWN_MS,
  isSameOriginRequest,
  isValidUuid,
  launchpadCommentCreateResource,
  launchpadCommentDeleteResource,
  normalizeCommentBody,
  readBoundedText,
} from "@/lib/launchpad/community";
import { verifyWalletAuthorization } from "@/lib/walletAuthorization";

const CHAIN_ID = CHAIN_CONFIG.chainId;
const MAX_POST_BYTES = 8_192;
const MAX_DELETE_BYTES = 4_096;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function isRegisteredLaunchpadToken(token: string): Promise<boolean> {
  const info = await factoryAt().getTokenInfo(token);
  const curve = String(info.curve ?? info[0] ?? "");
  return ethers.utils.isAddress(curve) && curve !== ethers.constants.AddressZero;
}

async function readComments(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? "";
  if (!ethers.utils.isAddress(token)) {
    return json(400, { error: "A valid token address is required." });
  }
  const rawLimit = Number(url.searchParams.get("limit") ?? DEFAULT_LIMIT);
  const limit = Number.isFinite(rawLimit)
    ? Math.min(Math.max(Math.trunc(rawLimit), 1), MAX_LIMIT)
    : DEFAULT_LIMIT;

  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("launchpad_token_comments")
      .select("id, chain_id, token_address, author_address, body, created_at")
      .eq("chain_id", CHAIN_ID)
      .eq("token_address", token.toLowerCase())
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw error;
    return json(200, { comments: data ?? [] });
  } catch {
    return json(503, { error: "Could not load comments right now." });
  }
}

async function createComment(request: Request) {
  if (!isSameOriginRequest(request)) {
    return json(403, { error: "A same-origin request is required." });
  }
  const bodyText = await readBoundedText(request, MAX_POST_BYTES);
  if (bodyText === null) return json(413, { error: "Request is too large." });

  let payload: { token?: unknown; body?: unknown; authorization?: unknown };
  try {
    payload = JSON.parse(bodyText) as typeof payload;
  } catch {
    return json(400, { error: "Invalid request body." });
  }

  if (typeof payload.token !== "string" || !ethers.utils.isAddress(payload.token)) {
    return json(400, { error: "A valid token address is required." });
  }
  let cleanBody: string;
  try {
    cleanBody = normalizeCommentBody(payload.body);
  } catch (error) {
    return json(400, {
      error: error instanceof Error ? error.message : "Invalid comment text.",
    });
  }

  const tokenChecksum = ethers.utils.getAddress(payload.token);
  const tokenLower = tokenChecksum.toLowerCase();
  const signer = verifyWalletAuthorization(
    payload.authorization,
    "launchpad-comment",
    new URL(request.url).origin,
    launchpadCommentCreateResource(CHAIN_ID, tokenChecksum, cleanBody),
  );
  if (!signer) {
    return json(401, { error: "Sign the comment with your connected wallet to post." });
  }

  try {
    const registered = await isRegisteredLaunchpadToken(tokenChecksum);
    if (!registered) {
      return json(404, { error: "Token is not registered with the launchpad factory." });
    }
  } catch {
    return json(503, { error: "Could not verify this token on the network. Please retry." });
  }

  const authorLower = signer.toLowerCase();
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: latest, error: latestError } = await supabaseAdmin
      .from("launchpad_token_comments")
      .select("created_at")
      .eq("author_address", authorLower)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latestError) throw latestError;
    if (latest?.created_at) {
      const elapsed = Date.now() - Date.parse(latest.created_at);
      if (Number.isFinite(elapsed) && elapsed < COMMENT_COOLDOWN_MS) {
        return json(429, { error: "Please wait a few seconds before posting another comment." });
      }
    }

    const { data, error } = await supabaseAdmin
      .from("launchpad_token_comments")
      .insert({
        chain_id: CHAIN_ID,
        token_address: tokenLower,
        author_address: authorLower,
        body: cleanBody,
      })
      .select("id, chain_id, token_address, author_address, body, created_at")
      .single();
    if (error) throw error;
    return json(201, { comment: data });
  } catch {
    return json(503, { error: "Could not save your comment. Please retry." });
  }
}

async function deleteComment(request: Request) {
  if (!isSameOriginRequest(request)) {
    return json(403, { error: "A same-origin request is required." });
  }
  const bodyText = await readBoundedText(request, MAX_DELETE_BYTES);
  if (bodyText === null) return json(413, { error: "Request is too large." });

  let payload: { id?: unknown; authorization?: unknown };
  try {
    payload = JSON.parse(bodyText) as typeof payload;
  } catch {
    return json(400, { error: "Invalid request body." });
  }

  if (!isValidUuid(payload.id)) {
    return json(400, { error: "A valid comment ID is required." });
  }

  const commentId = payload.id.toLowerCase();
  const signer = verifyWalletAuthorization(
    payload.authorization,
    "launchpad-comment",
    new URL(request.url).origin,
    launchpadCommentDeleteResource(CHAIN_ID, commentId),
  );
  if (!signer) {
    return json(401, { error: "Sign with the comment author wallet to delete." });
  }

  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("launchpad_token_comments")
      .delete()
      .eq("id", commentId)
      .eq("chain_id", CHAIN_ID)
      .eq("author_address", signer.toLowerCase())
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      return json(404, { error: "Comment not found or not owned by this wallet." });
    }
    return json(200, { deletedId: data.id });
  } catch {
    return json(503, { error: "Could not delete the comment. Please retry." });
  }
}

export const Route = createFileRoute("/api/public/launchpad-comments")({
  server: {
    handlers: {
      GET: ({ request }: { request: Request }) => readComments(request),
      POST: ({ request }: { request: Request }) => createComment(request),
      DELETE: ({ request }: { request: Request }) => deleteComment(request),
    },
  },
  // The TanStack route generator does not type API-only file routes yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
} as any);
