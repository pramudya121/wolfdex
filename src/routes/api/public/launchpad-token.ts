import { ethers } from "ethers";
import { createFileRoute } from "@tanstack/react-router";
import { CONTRACTS } from "@/config/contracts";
import { findTokenCreated, factoryAt, fetchTokenMeta } from "@/lib/launchpad/chain";
import {
  launchpadMetadataResource,
  normalizeLaunchpadSocialLinks,
} from "@/lib/launchpad/socialLinks";
import { verifyWalletAuthorization } from "@/lib/walletAuthorization";
import { resolveSupabaseUrl } from "@/integrations/supabase/serverEnv";
import type { Json } from "@/integrations/supabase/types";

const MAX_BODY_BYTES = 8_192;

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
    const base = resolveSupabaseUrl();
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

  let body: {
    transactionHash?: unknown;
    logoUrl?: unknown;
    socialLinks?: unknown;
    authorization?: unknown;
  };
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

    let socialLinks;
    try {
      socialLinks = normalizeLaunchpadSocialLinks(body.socialLinks);
    } catch (error) {
      return json(400, {
        error: error instanceof Error ? error.message : "Social links are invalid.",
      });
    }

    const logoUrl = safeLogoUrl(body.logoUrl, creator);
    if (logoUrl === undefined)
      return json(400, { error: "Logo URL is not an authorized token-logo object." });

    const hasCreatorMetadata = Object.keys(socialLinks).length > 0 || Boolean(logoUrl);
    if (hasCreatorMetadata) {
      const authorization = verifyWalletAuthorization(
        body.authorization,
        "launchpad-metadata",
        new URL(request.url).origin,
        launchpadMetadataResource(tokenAddress, socialLinks),
      );
      if (!authorization || authorization.toLowerCase() !== creator.toLowerCase()) {
        return json(401, { error: "Sign the token metadata update with its creator wallet." });
      }
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existing, error: lookupError } = await supabaseAdmin
      .from("launchpad_tokens")
      .select("address, logo_url, verified, social_links")
      .ilike("address", tokenAddress)
      .maybeSingle();
    if (lookupError)
      return json(503, { error: "Token was verified, but the registry could not be updated." });

    const savedAddress = existing?.address ?? tokenAddress;
    const savedSocialLinks = hasCreatorMetadata ? socialLinks : (existing?.social_links ?? {});
    const savedLogoUrl = logoUrl ?? existing?.logo_url ?? null;
    const savedVerified = existing?.verified ?? false;
    const { error } = await supabaseAdmin.from("launchpad_tokens").upsert(
      {
        address: savedAddress,
        name,
        symbol,
        decimals,
        logo_url: savedLogoUrl,
        social_links: savedSocialLinks as Json,
        creator,
        verified: savedVerified,
      },
      { onConflict: "address" },
    );
    if (error)
      return json(503, { error: "Token was verified, but the registry could not be updated." });
    return json(200, {
      token: {
        address: savedAddress,
        name,
        symbol,
        decimals,
        logo_url: savedLogoUrl,
        social_links: savedSocialLinks as Json,
        creator,
        verified: savedVerified,
      },
    });
  } catch {
    return json(503, { error: "Could not verify the token on the network. Please retry." });
  }
}

const OWNABLE_ABI = ["function owner() view returns (address)"];

async function readRegistry(request: Request) {
  const url = new URL(request.url);
  const addressParam = url.searchParams.get("token");
  if (addressParam !== null && !ethers.utils.isAddress(addressParam)) {
    return json(400, { error: "A valid token address is required." });
  }
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let query = supabaseAdmin
      .from("launchpad_tokens")
      .select(
        "address, name, symbol, decimals, logo_url, social_links, creator, verified, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(500);
    if (addressParam) {
      query = query.ilike("address", ethers.utils.getAddress(addressParam));
    }
    const { data, error } = await query;
    if (error) throw error;
    return json(200, { tokens: data ?? [] });
  } catch {
    return json(503, { error: "Could not read launchpad token registry." });
  }
}

async function updateMetadata(request: Request) {
  if (!validOrigin(request)) return json(403, { error: "A same-origin request is required." });
  const bodyText = await readBoundedBody(request);
  if (bodyText === null) return json(413, { error: "Request is too large." });

  let body: {
    token?: unknown;
    logoUrl?: unknown;
    socialLinks?: unknown;
    authorization?: unknown;
  };
  try {
    body = JSON.parse(bodyText) as typeof body;
  } catch {
    return json(400, { error: "Invalid request body." });
  }

  if (typeof body.token !== "string" || !ethers.utils.isAddress(body.token)) {
    return json(400, { error: "A valid token address is required." });
  }

  let socialLinks;
  try {
    socialLinks = normalizeLaunchpadSocialLinks(body.socialLinks);
  } catch (error) {
    return json(400, {
      error: error instanceof Error ? error.message : "Social links are invalid.",
    });
  }

  const tokenAddress = ethers.utils.getAddress(body.token);
  const signer = verifyWalletAuthorization(
    body.authorization,
    "launchpad-metadata",
    new URL(request.url).origin,
    launchpadMetadataResource(tokenAddress, socialLinks),
  );
  if (!signer) {
    return json(401, { error: "Sign the token metadata update with an authorized wallet." });
  }

  const logoUrl = safeLogoUrl(body.logoUrl, signer);
  if (logoUrl === undefined) {
    return json(400, { error: "Logo URL is not an authorized token-logo object." });
  }

  try {
    const factory = factoryAt();
    const provider = factory.provider as ethers.providers.Provider;
    const ownerContract = new ethers.Contract(CONTRACTS.AGGREGATOR, OWNABLE_ABI, provider);
    const [factoryInfo, aggregatorOwner, meta] = await Promise.all([
      factory.getTokenInfo(tokenAddress),
      ownerContract.owner().catch(() => ""),
      fetchTokenMeta(tokenAddress),
    ]);

    const curve = String(factoryInfo.curve ?? factoryInfo[0] ?? "");
    const creator = String(factoryInfo.creator ?? factoryInfo[1] ?? "");
    if (
      !ethers.utils.isAddress(curve) ||
      curve === ethers.constants.AddressZero ||
      !ethers.utils.isAddress(creator)
    ) {
      return json(404, { error: "Token is not registered with the launchpad factory." });
    }

    const signerLower = signer.toLowerCase();
    const isAuthorized =
      signerLower === creator.toLowerCase() ||
      (ethers.utils.isAddress(aggregatorOwner) && signerLower === aggregatorOwner.toLowerCase());
    if (!isAuthorized) {
      return json(403, {
        error: "Only the token creator or platform owner can edit this profile.",
      });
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

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existing, error: lookupError } = await supabaseAdmin
      .from("launchpad_tokens")
      .select("address, logo_url, verified, social_links")
      .ilike("address", tokenAddress)
      .maybeSingle();
    if (lookupError) {
      return json(503, { error: "Could not read existing token registry record." });
    }

    const savedAddress = existing?.address ?? tokenAddress;
    const savedLogoUrl = body.logoUrl === null ? null : (logoUrl ?? existing?.logo_url ?? null);
    const savedSocialLinks =
      body.socialLinks !== undefined ? socialLinks : (existing?.social_links ?? {});
    const savedVerified = existing?.verified ?? false;

    const { error } = await supabaseAdmin.from("launchpad_tokens").upsert(
      {
        address: savedAddress,
        name,
        symbol,
        decimals,
        logo_url: savedLogoUrl,
        social_links: savedSocialLinks as Json,
        creator: ethers.utils.getAddress(creator),
        verified: savedVerified,
      },
      { onConflict: "address" },
    );
    if (error) return json(503, { error: "Could not update the token registry record." });

    return json(200, {
      token: {
        address: savedAddress,
        name,
        symbol,
        decimals,
        logo_url: savedLogoUrl,
        social_links: savedSocialLinks as Json,
        creator: ethers.utils.getAddress(creator),
        verified: savedVerified,
      },
    });
  } catch {
    return json(503, { error: "Could not verify the token on the network. Please retry." });
  }
}

export const Route = createFileRoute("/api/public/launchpad-token")({
  server: {
    handlers: {
      GET: ({ request }: { request: Request }) => readRegistry(request),
      POST: ({ request }: { request: Request }) => handle(request),
      PATCH: ({ request }: { request: Request }) => updateMetadata(request),
    },
  },
  // The TanStack route generator does not type API-only file routes yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
} as any);
