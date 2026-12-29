/**
 * useLaunchpadRegistry — public, cross-device registry of launchpad tokens.
 * Stores name/symbol/decimals/logo_url in Supabase so every visitor sees the
 * real token info (not just the deploying browser).
 */
import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { TokenInfo } from "@/config/contracts";
import { uploadLogoWithWallet } from "@/lib/logoUpload";
import type { LaunchpadSocialLinks } from "@/lib/launchpad/socialLinks";
import type { WalletAuthorization } from "@/lib/walletAuthorization";

export interface RegistryToken {
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  logo_url: string | null;
  social_links?: unknown;
  creator: string | null;
  verified?: boolean;
}

const memCache: Map<string, RegistryToken> = new Map();
let listSubscribers: Array<() => void> = [];

function notify() {
  listSubscribers.forEach((fn) => fn());
}

export async function uploadTokenLogo(
  file: File,
  tokenAddress: string,
  signer: { getAddress(): Promise<string>; signMessage(message: string): Promise<string> },
): Promise<string> {
  if (file.size > 5 * 1024 * 1024) throw new Error("Logo too large (max 5 MB).");
  return uploadLogoWithWallet(file, signer, "token-logo-upload", tokenAddress);
}

export async function registerToken(
  transactionHash: string,
  logoUrl: string | null,
  socialLinks: LaunchpadSocialLinks,
  authorization: WalletAuthorization | null,
) {
  const response = await fetch("/api/public/launchpad-token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ transactionHash, logoUrl, socialLinks, authorization }),
  });
  const result = (await response.json().catch(() => ({}))) as {
    error?: string;
    token?: RegistryToken;
  };
  if (!response.ok || !result.token) {
    throw new Error(result.error || "Token registry update failed.");
  }

  const key = result.token.address.toLowerCase();
  const previous = memCache.get(key);
  memCache.set(key, { ...result.token, verified: previous?.verified ?? result.token.verified });
  notify();
}

export async function updateTokenMetadata(
  token: string,
  logoUrl: string | null | undefined,
  socialLinks: LaunchpadSocialLinks,
  authorization: WalletAuthorization,
): Promise<RegistryToken> {
  const response = await fetch("/api/public/launchpad-token", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token,
      logoUrl: logoUrl === undefined ? "" : logoUrl,
      socialLinks,
      authorization,
    }),
  });
  const result = (await response.json().catch(() => ({}))) as {
    error?: string;
    token?: RegistryToken;
  };
  if (!response.ok || !result.token) {
    throw new Error(result.error || "Token profile update failed.");
  }

  const key = result.token.address.toLowerCase();
  const previous = memCache.get(key);
  const nextToken: RegistryToken = {
    ...result.token,
    verified: previous?.verified ?? result.token.verified,
  };
  memCache.set(key, nextToken);
  notify();
  return nextToken;
}

function hydrateCache(rows: RegistryToken[]) {
  const next = new Map<string, RegistryToken>();
  rows.forEach((row) => next.set(row.address.toLowerCase(), row));
  memCache.clear();
  next.forEach((value, key) => memCache.set(key, value));
}

async function fetchRegistryViaApi(): Promise<RegistryToken[] | null> {
  try {
    const response = await fetch("/api/public/launchpad-token");
    if (!response.ok) return null;
    const payload = (await response.json()) as { tokens?: RegistryToken[] };
    return Array.isArray(payload.tokens) ? payload.tokens : null;
  } catch {
    return null;
  }
}

export function useLaunchpadRegistry() {
  const [tokens, setTokens] = useState<RegistryToken[]>(() => Array.from(memCache.values()));
  const [loading, setLoading] = useState(memCache.size === 0);

  const refresh = useCallback(async () => {
    try {
      const apiRows = await fetchRegistryViaApi();
      if (apiRows) {
        hydrateCache(apiRows);
        setTokens(apiRows);
        setLoading(false);
        return;
      }
      const { data, error } = await supabase
        .from("launchpad_tokens")
        .select("*")
        .order("created_at", { ascending: false });
      if (!error && data) {
        const rows = data as RegistryToken[];
        hydrateCache(rows);
        setTokens(rows);
      }
    } catch {
      // Keep any previously loaded registry tokens on transient errors.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const sub = () => setTokens(Array.from(memCache.values()));
    listSubscribers.push(sub);
    // Realtime: any insert/update refreshes everywhere.
    // Use a unique channel name per mount so StrictMode double-mount /
    // hot-reload never re-subscribes a torn-down channel.
    let channel: ReturnType<typeof supabase.channel> | null = null;
    try {
      channel = supabase.channel(`launchpad_tokens_changes_${Math.random().toString(36).slice(2)}`);
      channel
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "launchpad_tokens" },
          () => void refresh(),
        )
        .subscribe();
    } catch {
      // Realtime may be unavailable when client env points to a different project.
    }
    return () => {
      listSubscribers = listSubscribers.filter((s) => s !== sub);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [refresh]);

  return { tokens, loading, refresh };
}

/** Synchronous lookup from the in-memory cache (fed by useLaunchpadRegistry). */
export function getRegistryToken(address: string): RegistryToken | undefined {
  return memCache.get(address.toLowerCase());
}

/** Convert registry row → TokenInfo for swap/token modals. */
export function registryToTokenInfo(r: RegistryToken): TokenInfo {
  return {
    address: r.address,
    symbol: r.symbol,
    name: r.name,
    decimals: r.decimals,
    logo: r.logo_url || "/images/wdex-logo.png",
  };
}
