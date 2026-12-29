import { supabase } from "@/integrations/supabase/client";
import {
  createWalletAuthorization,
  type WalletAuthorization,
  type WalletAuthorizationPurpose,
} from "@/lib/walletAuthorization";

type MessageSigner = {
  getAddress(): Promise<string>;
  signMessage(message: string): Promise<string>;
};

export async function uploadLogoWithWallet(
  file: File,
  signer: MessageSigner,
  purpose: Extract<
    WalletAuthorizationPurpose,
    "token-logo-upload" | "launchpad-metadata" | "ecosystem-dapp"
  >,
  resource: string,
): Promise<string> {
  const address = await signer.getAddress();
  const authorization = await createWalletAuthorization(
    signer,
    address,
    purpose,
    window.location.origin,
    resource,
  );
  return uploadSignedLogo(file, authorization, purpose);
}

export async function uploadSignedLogo(
  file: File,
  authorization: WalletAuthorization,
  purpose: Extract<
    WalletAuthorizationPurpose,
    "token-logo-upload" | "launchpad-metadata" | "ecosystem-dapp"
  >,
): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  form.append("authorization", JSON.stringify(authorization));
  form.append("purpose", purpose);

  const response = await fetch("/api/public/token-logo", { method: "POST", body: form });
  const result = (await response.json().catch(() => ({}))) as {
    error?: string;
    path?: string;
    publicUrl?: string | null;
  };
  if (!response.ok || !result.path) {
    throw new Error(result.error || "Logo upload was rejected. Please retry.");
  }

  const expectedPrefix = `${authorization.address.toLowerCase()}/`;
  if (!result.path.startsWith(expectedPrefix))
    throw new Error("The uploaded logo path did not match the signing wallet.");
  if (typeof result.publicUrl === "string" && result.publicUrl.length > 0) {
    try {
      const parsed = new URL(result.publicUrl);
      if (
        (parsed.protocol === "https:" || parsed.protocol === "http:") &&
        parsed.pathname.endsWith(`/storage/v1/object/public/token-logos/${result.path}`)
      ) {
        return parsed.toString();
      }
    } catch {
      // Fall through to browser client URL resolution.
    }
  }
  const { data } = supabase.storage.from("token-logos").getPublicUrl(result.path);
  if (!data.publicUrl) throw new Error("Could not resolve the public logo URL.");
  return data.publicUrl;
}
