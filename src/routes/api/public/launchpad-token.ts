import { ethers } from "ethers";
import { createFileRoute } from "@tanstack/react-router";
import { CONTRACTS } from "@/config/contracts";
import { findTokenCreated, factoryAt, fetchTokenMeta } from "@/lib/launchpad/chain";

const MAX_BODY_BYTES = 2_048;

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function validOrigin(request: Request): boolean {
  const value = request.headers.get("origin");
  if (!value) return false;
  try {
    const origin = new URL(value);
    const requestOrigin = new URL(request.url).origin;
    return (
      origin.origin === value &&
      origin.origin === requestOrigin &&
      !origin.username &&
      !origin.password &&
      (origin.protocol === "https:" ||
        (origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname)))
    );
  } catch {
    return false;
  }
}

async function readBoundedBody(request: Request): Promise<string | null> {
  const length = request.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_BODY_BYTES)) return null;
  if (!request.body) return "";

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

function safeLogoUrl(value: unknown, creator: string): string | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || value.length > 1_024) return undefined;
  try {
    const base = process.env.SUPABASE_URL;
    if (!base) return undefined;
    const expectedOrigin = new URL(base).origin;
    const parsed = new URL(value);
    const pathPrefix = `/storage/v1/object/public/token-logos/${creator.toLowerCase()}/`;
    if (
      parsed.origin !== expectedOrigin ||
      parsed.username ||
      parsed.password ||
      parsed.search ||
      parsed.hash ||
      !parsed.pathname.startsWith(pathPrefix)
    ) {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

async function handle(request: Request) {
  if (!validOrigin(request)) return json(403, { error: "A same-origin request is required." });
  const bodyText = await readBoundedBody(request);
  if (bodyText === null) return json(413, { error: "Request is too large." });

  let body: { transactionHash?: unknown; logoUrl?: unknown };
  try {
    body = JSON.parse(bodyText) as typeof body;
  } catch {
    return json(400, { error: "Invalid request body." });
  }
  const transactionHash = body.transactionHash;
  if (typeof transactionHash !== "string" || !/^0x[0-9a-f]{64}$/i.test(transactionHash)) {
    return json(400, { error: "A valid token-creation transaction hash is required." });
  }

  try {
    const provider = factoryAt().provider as ethers.providers.Provider;
    const receipt = await provider.getTransactionReceipt(transactionHash);
    if (!receipt) return json(404, { error: "Token creation transaction was not found." });
    if (receipt.status !== 1)
      return json(422, { error: "Token creation transaction did not succeed." });
    if (receipt.to?.toLowerCase() !== CONTRACTS.LAUNCHPAD_FACTORY.toLowerCase()) {
      return json(422, { error: "Transaction was not sent to the launchpad factory." });
    }

    const created = findTokenCreated(receipt.logs);
    if (
      !created ||
      !ethers.utils.isAddress(created.token) ||
      !ethers.utils.isAddress(created.curve) ||
      !ethers.utils.isAddress(created.creator)
    ) {
      return json(422, { error: "Transaction did not create a launchpad token." });
    }

    const tokenAddress = ethers.utils.getAddress(created.token);
    const creator = ethers.utils.getAddress(created.creator);
    const [meta, factoryInfo] = await Promise.all([
      fetchTokenMeta(tokenAddress),
      factoryAt().getTokenInfo(tokenAddress),
    ]);
    const recordedCurve = String(factoryInfo.curve ?? factoryInfo[0] ?? "");
    const recordedCreator = String(factoryInfo.creator ?? factoryInfo[1] ?? "");
    if (
      !ethers.utils.isAddress(recordedCurve) ||
      recordedCurve.toLowerCase() !== created.curve.toLowerCase() ||
      !ethers.utils.isAddress(recordedCreator) ||
      recordedCreator.toLowerCase() !== creator.toLowerCase()
    ) {
      return json(422, { error: "Token event did not match the factory record." });
    }

    const name = meta.name?.trim();
    const symbol = meta.symbol?.trim();
    const decimals = meta.decimals;
    if (
      !name ||
      name.length < 2 ||
      name.length > 32 ||
      !symbol ||
      symbol.length < 2 ||
      symbol.length > 11 ||
      !Number.isInteger(decimals) ||
      decimals < 0 ||
      decimals > 36
    ) {
      return json(422, { error: "Token metadata did not meet registry requirements." });
    }

    const logoUrl = safeLogoUrl(body.logoUrl, creator);
    if (logoUrl === undefined)
      return json(400, { error: "Logo URL is not an authorized token-logo object." });

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("launchpad_tokens").upsert(
      {
        address: tokenAddress,
        name,
        symbol,
        decimals,
        logo_url: logoUrl,
        creator,
      },
      { onConflict: "address", ignoreDuplicates: !logoUrl },
    );
    if (error)
      return json(503, { error: "Token was verified, but the registry could not be updated." });
    return json(200, {
      token: {
        address: tokenAddress,
        name,
        symbol,
        decimals,
        logo_url: logoUrl,
        creator,
        verified: false,
      },
    });
  } catch {
    return json(503, { error: "Could not verify the token on the network. Please retry." });
  }
}

export const Route = createFileRoute("/api/public/launchpad-token")({
  server: {
    handlers: {
      POST: ({ request }: { request: Request }) => handle(request),
    },
  },
  // The TanStack route generator does not type API-only file routes yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
} as any);
