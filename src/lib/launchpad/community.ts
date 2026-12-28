import { ethers } from "ethers";

export const WATCHLIST_RESOURCE = "launchpad-watchlist";
export const MAX_WATCHLIST_TOKENS = 200;
export const MAX_COMMENT_LENGTH = 500;
export const COMMENT_COOLDOWN_MS = 5_000;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Reject ASCII control chars except tab (\x09) and line feed (\x0A).
// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_REGEX = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/;

export interface LaunchpadComment {
  id: string;
  chain_id: number;
  token_address: string;
  author_address: string;
  body: string;
  created_at: string;
}

export function normalizeCommentBody(value: unknown): string {
  if (typeof value !== "string") {
    throw new Error("Comment text is required.");
  }
  const normalized = value.replace(/\r\n?/g, "\n").trim();
  if (normalized.length === 0) {
    throw new Error("Write a comment before posting.");
  }
  if (normalized.length > MAX_COMMENT_LENGTH) {
    throw new Error(`Comments must be ${MAX_COMMENT_LENGTH} characters or fewer.`);
  }
  if (CONTROL_CHAR_REGEX.test(normalized)) {
    throw new Error("Comment contains unsupported control characters.");
  }
  return normalized;
}

export function launchpadCommentCreateResource(
  chainId: number,
  tokenAddress: string,
  body: string,
): string {
  const address = ethers.utils.getAddress(tokenAddress).toLowerCase();
  const digest = ethers.utils.keccak256(ethers.utils.toUtf8Bytes(body));
  return `post:${chainId}:${address}:${digest}`;
}

export function launchpadCommentDeleteResource(chainId: number, commentId: string): string {
  if (!isValidUuid(commentId)) {
    throw new Error("Invalid comment identifier.");
  }
  return `delete:${chainId}:${commentId.toLowerCase()}`;
}

export function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value);
}

export function isSameOriginRequest(request: Request): boolean {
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

export async function readBoundedText(request: Request, maxBytes: number): Promise<string | null> {
  const length = request.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes)) return null;
  if (!request.body) return "";

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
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
