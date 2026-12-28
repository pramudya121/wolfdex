import { ethers } from "ethers";

export type WalletAuthorizationPurpose =
  | "ai-agent"
  | "token-logo-upload"
  | "launchpad-metadata"
  | "launchpad-watchlist"
  | "launchpad-comment"
  | "ecosystem-dapp"
  | "airdrop-claim";

export interface WalletAuthorization {
  address: string;
  expiresAt: number;
  nonce: string;
  origin: string;
  resource: string;
  signature: string;
}

const PURPOSE_LABELS: Record<WalletAuthorizationPurpose, string> = {
  "ai-agent": "AI assistant access",
  "token-logo-upload": "token logo upload",
  "launchpad-metadata": "launchpad metadata update",
  "launchpad-watchlist": "launchpad watchlist update",
  "launchpad-comment": "launchpad comment",
  "ecosystem-dapp": "ecosystem management",
  "airdrop-claim": "airdrop task claim",
};

const AUTHORIZATION_TTL_MS: Record<WalletAuthorizationPurpose, number> = {
  "ai-agent": 12 * 60 * 60 * 1000,
  "token-logo-upload": 5 * 60 * 1000,
  "launchpad-metadata": 5 * 60 * 1000,
  "launchpad-watchlist": 60 * 60 * 1000,
  "launchpad-comment": 5 * 60 * 1000,
  "ecosystem-dapp": 10 * 60 * 1000,
  "airdrop-claim": 12 * 60 * 60 * 1000,
};

export function buildWalletAuthorizationMessage(
  authorization: Omit<WalletAuthorization, "signature">,
  purpose: WalletAuthorizationPurpose,
): string {
  return [
    `WolfDex ${PURPOSE_LABELS[purpose]} authorization`,
    `Origin: ${authorization.origin}`,
    `Wallet: ${authorization.address.toLowerCase()}`,
    `Resource: ${authorization.resource}`,
    `Expires: ${authorization.expiresAt}`,
    `Nonce: ${authorization.nonce}`,
  ].join("\n");
}

export async function createWalletAuthorization(
  signer: { signMessage(message: string): Promise<string> },
  address: string,
  purpose: WalletAuthorizationPurpose,
  origin: string,
  resource: string,
  now = Date.now(),
): Promise<WalletAuthorization> {
  if (!ethers.utils.isAddress(address)) throw new Error("Connect a valid wallet first.");
  if (!resource || resource.length > 400) throw new Error("Invalid authorization target.");

  const nonceBytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(nonceBytes);
  const nonce = Array.from(nonceBytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const unsigned = {
    address: ethers.utils.getAddress(address),
    expiresAt: now + AUTHORIZATION_TTL_MS[purpose],
    nonce,
    origin,
    resource,
  };
  const signature = await signer.signMessage(buildWalletAuthorizationMessage(unsigned, purpose));
  return { ...unsigned, signature };
}

export function verifyWalletAuthorization(
  value: unknown,
  purpose: WalletAuthorizationPurpose,
  expectedOrigin: string,
  expectedResource: string,
  now = Date.now(),
): string | null {
  if (!value || typeof value !== "object") return null;
  const authorization = value as Partial<WalletAuthorization>;
  if (typeof authorization.address !== "string" || !ethers.utils.isAddress(authorization.address))
    return null;
  if (authorization.origin !== expectedOrigin) return null;
  if (typeof authorization.resource !== "string" || authorization.resource !== expectedResource)
    return null;
  if (!authorization.resource || authorization.resource.length > 400) return null;
  if (typeof authorization.expiresAt !== "number" || !Number.isSafeInteger(authorization.expiresAt))
    return null;
  if (
    authorization.expiresAt <= now ||
    authorization.expiresAt > now + AUTHORIZATION_TTL_MS[purpose] + 60_000
  )
    return null;
  if (typeof authorization.nonce !== "string" || !/^[0-9a-f]{32}$/i.test(authorization.nonce))
    return null;
  if (
    typeof authorization.signature !== "string" ||
    !/^0x[0-9a-f]{130}$/i.test(authorization.signature)
  )
    return null;

  try {
    const unsigned = {
      address: authorization.address,
      expiresAt: authorization.expiresAt,
      nonce: authorization.nonce,
      origin: authorization.origin,
      resource: authorization.resource,
    };
    const recovered = ethers.utils.verifyMessage(
      buildWalletAuthorizationMessage(unsigned, purpose),
      authorization.signature,
    );
    if (recovered.toLowerCase() !== authorization.address.toLowerCase()) return null;
    return ethers.utils.getAddress(recovered);
  } catch {
    return null;
  }
}
