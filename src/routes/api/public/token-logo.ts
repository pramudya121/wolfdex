import { ethers } from "ethers";
import { createFileRoute } from "@tanstack/react-router";
import { CONTRACTS } from "@/config/contracts";
import { factoryAt } from "@/lib/launchpad/chain";
import { tokenAddressFromMetadataResource } from "@/lib/launchpad/socialLinks";
import {
  verifyWalletAuthorization,
  type WalletAuthorizationPurpose,
} from "@/lib/walletAuthorization";

const MAX_LOGO_BYTES = 5 * 1024 * 1024;
const PURPOSES = new Set<WalletAuthorizationPurpose>([
  "token-logo-upload",
  "launchpad-metadata",
  "ecosystem-dapp",
]);
const OWNABLE_ABI = ["function owner() view returns (address)"];
const MAX_REQUEST_BYTES = MAX_LOGO_BYTES + 64 * 1024;

type UploadAuthorization = {
  address?: unknown;
  resource?: unknown;
  expiresAt?: unknown;
  nonce?: unknown;
  origin?: unknown;
  signature?: unknown;
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function detectImage(bytes: Uint8Array): { extension: string; contentType: string } | null {
  if (
    bytes.length >= 8 &&
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, index) => bytes[index] === value)
  ) {
    return { extension: "png", contentType: "image/png" };
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { extension: "jpg", contentType: "image/jpeg" };
  }
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    return { extension: "webp", contentType: "image/webp" };
  }
  return null;
}

async function verifyUploadAuthority(
  purpose: WalletAuthorizationPurpose,
  signer: string,
  resource: string,
) {
  const signerLower = signer.toLowerCase();
  // Use the shared provider pool so a busy or lagging RPC does not reject the upload.
  const factory = factoryAt();
  const ownerContract = new ethers.Contract(
    CONTRACTS.AGGREGATOR,
    OWNABLE_ABI,
    factory.provider as ethers.providers.Provider,
  );
  const owner = String(await ownerContract.owner().catch(() => "")).toLowerCase();
  if (purpose === "ecosystem-dapp") return signerLower === owner;
  if (owner && signerLower === owner) return true;

  const tokenInfo = await factory.getTokenInfo(resource);
  const creator = String(tokenInfo.creator ?? tokenInfo[1]).toLowerCase();
  return signerLower === creator;
}

async function readBoundedBody(request: Request): Promise<ArrayBuffer | null> {
  if (!request.body) return new ArrayBuffer(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_REQUEST_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new ArrayBuffer(total);
  const bytes = new Uint8Array(body);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

async function handle(request: Request) {
  const originHeader = request.headers.get("origin");
  let origin: URL;
  try {
    if (!originHeader) return json(403, { error: "A signed same-origin upload is required." });
    origin = new URL(originHeader);
    if (origin.origin !== originHeader || origin.username || origin.password) {
      return json(403, { error: "Invalid request origin." });
    }
    if (
      origin.protocol !== "https:" &&
      !(origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname))
    ) {
      return json(403, { error: "Invalid request origin." });
    }
  } catch {
    return json(403, { error: "Invalid request origin." });
  }

  const contentLengthHeader = request.headers.get("content-length");
  const contentLength = contentLengthHeader === null ? 0 : Number(contentLengthHeader);
  if (!Number.isSafeInteger(contentLength) || contentLength < 0) {
    return json(400, { error: "Invalid request size." });
  }
  if (contentLength > MAX_REQUEST_BYTES) {
    return json(413, { error: "Logo too large (max 5 MB)." });
  }

  const body = await readBoundedBody(request);
  if (!body) return json(413, { error: "Logo too large (max 5 MB)." });

  const headers = new Headers(request.headers);
  headers.delete("content-length");
  let form: FormData;
  try {
    const boundedRequest = new Request(request.url, { method: "POST", headers, body });
    form = await boundedRequest.formData();
  } catch {
    return json(400, { error: "Invalid upload form." });
  }

  const file = form.get("file");
  const purposeValue = form.get("purpose");
  const authorizationValue = form.get("authorization");
  if (!(file instanceof File) || file.size < 1 || file.size > MAX_LOGO_BYTES) {
    return json(400, { error: "Choose an image up to 5 MB." });
  }
  if (
    typeof purposeValue !== "string" ||
    !PURPOSES.has(purposeValue as WalletAuthorizationPurpose)
  ) {
    return json(400, { error: "Invalid upload purpose." });
  }

  let authorization: UploadAuthorization;
  try {
    if (typeof authorizationValue !== "string" || authorizationValue.length > 2_000)
      throw new Error("invalid");
    authorization = JSON.parse(authorizationValue) as UploadAuthorization;
  } catch {
    return json(400, { error: "Invalid wallet authorization." });
  }

  const purpose = purposeValue as WalletAuthorizationPurpose;
  const resource = typeof authorization.resource === "string" ? authorization.resource : "";
  if (purpose === "ecosystem-dapp" && resource !== "ecosystem") {
    return json(400, { error: "Invalid upload target." });
  }
  const tokenAddress =
    purpose === "launchpad-metadata"
      ? tokenAddressFromMetadataResource(resource)
      : purpose === "token-logo-upload" && ethers.utils.isAddress(resource)
        ? ethers.utils.getAddress(resource)
        : null;
  if (purpose !== "ecosystem-dapp" && !tokenAddress) {
    return json(400, { error: "Invalid token address or metadata signature." });
  }

  const signer = verifyWalletAuthorization(authorization, purpose, origin.origin, resource);
  if (!signer) return json(401, { error: "Wallet authorization is invalid or expired." });

  try {
    const allowed = await verifyUploadAuthority(
      purpose,
      signer,
      purpose === "ecosystem-dapp" ? resource : tokenAddress!,
    );
    if (!allowed) return json(403, { error: "This wallet is not authorized to upload this logo." });
  } catch {
    return json(503, {
      error: "Could not verify wallet permissions on the network. Please retry.",
    });
  }

  const fileBytes = new Uint8Array(await file.arrayBuffer());
  const image = detectImage(fileBytes);
  if (!image) return json(415, { error: "Unsupported image content. Use PNG, JPG, or WEBP." });

  const safeAddress = signer.toLowerCase();
  const nonce = String(authorization.nonce).toLowerCase();
  const path = `${safeAddress}/${nonce}.${image.extension}`;

  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const bucket = supabaseAdmin.storage.from("token-logos");
    const { error } = await bucket.upload(path, fileBytes, {
      cacheControl: "31536000",
      contentType: image.contentType,
      upsert: false,
    });
    let created = true;
    if (error) {
      // A client retry of the same signed upload resolves to the same signer + nonce path,
      // so an object that is already there is a successful upload, not a conflict.
      const { data: existing } = await bucket.list(safeAddress, { search: nonce, limit: 1 });
      if (!existing?.length)
        return json(409, {
          error: "This signed upload has already been used or could not be stored.",
        });
      created = false;
    }
    const { data: urlData } = bucket.getPublicUrl(path);
    return json(created ? 201 : 200, { path, publicUrl: urlData?.publicUrl || null });
  } catch {
    return json(500, { error: "Logo upload failed. Please retry with a new wallet signature." });
  }
}

export const Route = createFileRoute("/api/public/token-logo")({
  server: {
    handlers: {
      POST: ({ request }: { request: Request }) => handle(request),
    },
  },
  // The TanStack route generator does not type API-only file routes yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
} as any);
