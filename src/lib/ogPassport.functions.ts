import { createServerFn } from "@tanstack/react-start";
import { ethers } from "ethers";
import { z } from "zod";
import { NFT_CHAIN, NFT_CONTRACT_ADDRESS, NFT_TOKEN_ID } from "@/config/nft";
import {
  OG_PASSPORT_POINT_MULTIPLIER,
  isOgPassportSource,
  type OgPassportRecordResult,
  type OgPassportStatusResult,
} from "@/lib/ogPassport";
import { isSameOriginRequest } from "@/lib/launchpad/community";

/**
 * OG Passport holder registry backed by Supabase. Holders receive a 1.25×
 * airdrop point multiplier. New holders are written right after a verified
 * mint on Base, and holder status can be re-checked trustlessly from the
 * contract's balanceOf when the database has not recorded the wallet yet.
 */

const QUERY_TIMEOUT_MS = 6_000;
const BASE_RPC_TIMEOUT_MS = 10_000;

const OG_PASSPORT_BALANCE_ABI = [
  "function balanceOf(address account, uint256 id) view returns (uint256)",
];

const walletSchema = z
  .string()
  .trim()
  .regex(/^0x[0-9a-fA-F]{40}$/)
  .transform((value) => value.toLowerCase());

const txHashSchema = z
  .string()
  .trim()
  .regex(/^0x[0-9a-fA-F]{64}$/)
  .transform((value) => value.toLowerCase());

export const recordOgPassportMintInputSchema = z.object({
  wallet: walletSchema,
  txHash: txHashSchema,
});

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}

let baseProvider: ethers.providers.StaticJsonRpcProvider | null = null;

function getBaseProvider(): ethers.providers.StaticJsonRpcProvider {
  if (!baseProvider) {
    baseProvider = new ethers.providers.StaticJsonRpcProvider(NFT_CHAIN.rpcUrl, {
      chainId: NFT_CHAIN.chainId,
      name: NFT_CHAIN.chainName,
    });
  }
  return baseProvider;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Base RPC timeout")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function readOnchainBalance(wallet: string): Promise<number | null> {
  try {
    const contract = new ethers.Contract(
      NFT_CONTRACT_ADDRESS,
      OG_PASSPORT_BALANCE_ABI,
      getBaseProvider(),
    );
    const balance = await withTimeout(
      contract.balanceOf(wallet, NFT_TOKEN_ID) as Promise<{ toString(): string }>,
      BASE_RPC_TIMEOUT_MS,
    );
    const parsed = Number(balance.toString());
    return Number.isFinite(parsed) ? parsed : null;
  } catch (error) {
    console.error(
      "[og-passport] on-chain balance read failed:",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

type MintVerification = { ok: true; quantity: number } | { ok: false; message: string };

async function verifyOgPassportMint(wallet: string, txHash: string): Promise<MintVerification> {
  try {
    const provider = getBaseProvider();
    const [tx, receipt] = await withTimeout(
      Promise.all([provider.getTransaction(txHash), provider.getTransactionReceipt(txHash)]),
      BASE_RPC_TIMEOUT_MS,
    );
    if (!tx || !receipt) {
      return { ok: false, message: "Mint transaction was not found on Base." };
    }
    if (receipt.status !== 1) {
      return { ok: false, message: "Mint transaction did not succeed on-chain." };
    }
    if (tx.from.toLowerCase() !== wallet) {
      return { ok: false, message: "The mint transaction was not sent by this wallet." };
    }
    if (!tx.to || tx.to.toLowerCase() !== NFT_CONTRACT_ADDRESS.toLowerCase()) {
      return { ok: false, message: "The transaction did not call the OG Passport contract." };
    }

    const balance = await readOnchainBalance(wallet);
    if (balance === null) {
      return { ok: false, message: "Could not confirm OG Passport ownership on Base." };
    }
    if (balance <= 0) {
      return { ok: false, message: "This wallet does not hold an OG Passport right now." };
    }
    return { ok: true, quantity: Math.min(100, Math.max(1, Math.floor(balance))) };
  } catch (error) {
    console.error(
      "[og-passport] mint verification failed:",
      error instanceof Error ? error.message : error,
    );
    return { ok: false, message: "Could not verify the mint transaction on Base." };
  }
}

export const getOgPassportStatus = createServerFn({ method: "GET" })
  .inputValidator((input: { wallet?: string | null; verifyOnchain?: boolean } | undefined) => ({
    wallet: input?.wallet ? walletSchema.parse(input.wallet) : null,
    verifyOnchain: Boolean(input?.verifyOnchain),
  }))
  .handler(async ({ data }): Promise<OgPassportStatusResult> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      const load = async () => {
        const signal = AbortSignal.timeout(QUERY_TIMEOUT_MS);
        const [holder, count] = await Promise.all([
          data.wallet
            ? supabaseAdmin
                .from("og_passport_holders")
                .select("wallet, source, multiplier, created_at")
                .eq("wallet", data.wallet)
                .abortSignal(signal)
                .maybeSingle()
            : Promise.resolve({ data: null, error: null }),
          supabaseAdmin
            .from("og_passport_holders")
            .select("wallet", { count: "exact", head: true })
            .abortSignal(signal),
        ]);
        if (holder.error) throw holder.error;
        if (count.error) throw count.error;
        return { holder: holder.data, holderCount: count.count ?? 0 };
      };

      let { holder, holderCount } = await load();

      // Trustless fallback: if the database has not seen this wallet yet but it
      // actually holds a passport on Base, record it from the contract balance.
      if (!holder && data.wallet && data.verifyOnchain) {
        const wallet = data.wallet;
        const balance = await readOnchainBalance(wallet);
        if (balance !== null && balance > 0) {
          const { error } = await supabaseAdmin
            .from("og_passport_holders")
            .upsert(
              {
                wallet,
                source: "onchain-sync",
                quantity: Math.min(100, Math.max(1, Math.floor(balance))),
              },
              { onConflict: "wallet", ignoreDuplicates: true },
            )
            .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS));
          if (!error) {
            ({ holder, holderCount } = await load());
          }
        }
      }

      const rawMultiplier = holder ? Number(holder.multiplier) : 1;
      const multiplier = Number.isFinite(rawMultiplier) && rawMultiplier > 0 ? rawMultiplier : 1;

      return {
        status: "ok",
        wallet: data.wallet,
        isHolder: Boolean(holder),
        multiplier: holder ? multiplier : 1,
        holderCount,
        source: holder && isOgPassportSource(holder.source) ? holder.source : null,
        recordedAt: holder?.created_at ?? null,
      };
    } catch (error) {
      console.error(
        "[og-passport] status unavailable:",
        error instanceof Error ? error.message : error,
      );
      return { status: "unavailable" };
    }
  });

export const recordOgPassportMint = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => recordOgPassportMintInputSchema.parse(input))
  .handler(async ({ data }): Promise<OgPassportRecordResult> => {
    const { getRequest } = await import("@tanstack/react-start/server");
    if (!isSameOriginRequest(getRequest())) {
      return { status: "unauthorized", message: "A same-origin request is required." };
    }

    const verification = await verifyOgPassportMint(data.wallet, data.txHash);
    if (!verification.ok) {
      return { status: "not-verified", message: verification.message };
    }

    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const signal = AbortSignal.timeout(QUERY_TIMEOUT_MS);

      const existing = await supabaseAdmin
        .from("og_passport_holders")
        .select("wallet, multiplier")
        .eq("wallet", data.wallet)
        .abortSignal(signal)
        .maybeSingle();
      if (existing.error) throw existing.error;
      if (existing.data) {
        return { status: "already-holder", multiplier: Number(existing.data.multiplier) };
      }

      const txUsed = await supabaseAdmin
        .from("og_passport_holders")
        .select("wallet")
        .eq("tx_hash", data.txHash)
        .abortSignal(signal)
        .maybeSingle();
      if (txUsed.error) throw txUsed.error;
      if (txUsed.data) {
        return {
          status: "not-verified",
          message: "This mint transaction is already linked to another holder.",
        };
      }

      const inserted = await supabaseAdmin
        .from("og_passport_holders")
        .insert({
          wallet: data.wallet,
          source: "mint",
          tx_hash: data.txHash,
          quantity: verification.quantity,
        })
        .select("multiplier")
        .abortSignal(signal);

      if (inserted.error) {
        if (isUniqueViolation(inserted.error)) {
          const raced = await supabaseAdmin
            .from("og_passport_holders")
            .select("multiplier")
            .eq("wallet", data.wallet)
            .abortSignal(signal)
            .maybeSingle();
          if (raced.data) {
            return { status: "already-holder", multiplier: Number(raced.data.multiplier) };
          }
        }
        throw inserted.error;
      }

      const multiplier = Number(inserted.data?.[0]?.multiplier);
      return {
        status: "recorded",
        multiplier:
          Number.isFinite(multiplier) && multiplier > 0 ? multiplier : OG_PASSPORT_POINT_MULTIPLIER,
      };
    } catch (error) {
      console.error(
        "[og-passport] mint record failed:",
        error instanceof Error ? error.message : error,
      );
      return { status: "unavailable", message: "Could not save your holder boost right now." };
    }
  });
