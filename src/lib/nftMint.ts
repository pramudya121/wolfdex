import { ethers } from "ethers";
import {
  NATIVE_CURRENCY_ADDRESS,
  NFT_CHAIN,
  NFT_CONTRACT_ADDRESS,
  NFT_TOKEN_ID,
} from "@/config/nft";
import { NFT_ABI, NFT_ABI_JSON } from "@/config/nftAbi";
import { decodeRpcError } from "@/lib/rpc";

let readProvider: ethers.providers.StaticJsonRpcProvider | null = null;

export function getNftReadProvider(): ethers.providers.StaticJsonRpcProvider {
  if (!readProvider) {
    readProvider = new ethers.providers.StaticJsonRpcProvider(NFT_CHAIN.rpcUrl, {
      chainId: NFT_CHAIN.chainId,
      name: NFT_CHAIN.chainName,
    });
  }
  return readProvider;
}

export const nftInterface = new ethers.utils.Interface(NFT_ABI_JSON);

export interface NftMintState {
  conditionId: string;
  startTimestamp: number;
  maxClaimableSupply: string;
  supplyClaimed: string;
  quantityLimitPerWallet: string;
  pricePerToken: string;
  currency: string;
  isNativeCurrency: boolean;
  priceLabel: string;
  /** How many editions this wallet already claimed in the active phase. */
  walletClaimed: string | null;
  /** ERC-1155 balance of this wallet for the OG Passport token id. */
  walletBalance: string | null;
}

export interface ClaimConditionLike {
  startTimestamp: number;
  maxClaimableSupply: string;
  supplyClaimed: string;
  quantityLimitPerWallet: string;
  currency: string;
  pricePerToken: string;
}

function isNativeCurrency(currency: string): boolean {
  return currency.toLowerCase() === NATIVE_CURRENCY_ADDRESS.toLowerCase();
}

export function formatMintPrice(pricePerToken: string, currency: string): string {
  if (isNativeCurrency(currency)) {
    return `${ethers.utils.formatEther(pricePerToken)} ${NFT_CHAIN.symbol}`;
  }
  return `${pricePerToken} units`;
}

export function formatMintTotal(
  condition: Pick<ClaimConditionLike, "pricePerToken" | "currency">,
  quantity: number,
): string {
  const total = ethers.BigNumber.from(condition.pricePerToken).mul(quantity);
  return formatMintPrice(total.toString(), condition.currency);
}

export async function fetchNftMintState(claimer?: string | null): Promise<NftMintState> {
  const contract = new ethers.Contract(NFT_CONTRACT_ADDRESS, NFT_ABI, getNftReadProvider());
  const conditionId: ethers.BigNumber = await contract.getActiveClaimConditionId(NFT_TOKEN_ID);
  const condition = await contract.getClaimConditionById(NFT_TOKEN_ID, conditionId);

  let walletClaimed: string | null = null;
  let walletBalance: string | null = null;
  if (claimer) {
    const [claimed, balance] = await Promise.all([
      contract.getSupplyClaimedByWallet(NFT_TOKEN_ID, conditionId, claimer),
      contract.balanceOf(claimer, NFT_TOKEN_ID),
    ]);
    walletClaimed = claimed.toString();
    walletBalance = balance.toString();
  }

  const currency = String(condition.currency);
  const pricePerToken = condition.pricePerToken.toString();

  return {
    conditionId: conditionId.toString(),
    startTimestamp: Number(condition.startTimestamp),
    maxClaimableSupply: condition.maxClaimableSupply.toString(),
    supplyClaimed: condition.supplyClaimed.toString(),
    quantityLimitPerWallet: condition.quantityLimitPerWallet.toString(),
    pricePerToken,
    currency,
    isNativeCurrency: isNativeCurrency(currency),
    priceLabel: formatMintPrice(pricePerToken, currency),
    walletClaimed,
    walletBalance,
  };
}

export interface MintEligibilityInput {
  nowSeconds: number;
  condition: ClaimConditionLike;
  walletClaimed: string | null;
  walletBalance?: string | null;
  quantity?: number;
}

export type MintEligibility =
  | { ok: true }
  | { ok: false; reason: "not-started" | "sold-out" | "wallet-limit"; message: string };

export function checkMintEligibility({
  nowSeconds,
  condition,
  walletClaimed,
  walletBalance,
  quantity = 1,
}: MintEligibilityInput): MintEligibility {
  const requested = ethers.BigNumber.from(quantity);

  if (nowSeconds < condition.startTimestamp) {
    return { ok: false, reason: "not-started", message: "The mint has not started yet." };
  }

  const maxSupply = ethers.BigNumber.from(condition.maxClaimableSupply);
  const claimed = ethers.BigNumber.from(condition.supplyClaimed);
  if (maxSupply.gt(0) && claimed.add(requested).gt(maxSupply)) {
    return { ok: false, reason: "sold-out", message: "This collection is minted out." };
  }

  if (walletBalance && ethers.BigNumber.from(walletBalance).gt(0)) {
    return {
      ok: false,
      reason: "wallet-limit",
      message: "This wallet already holds the OG Passport.",
    };
  }

  const perWallet = ethers.BigNumber.from(condition.quantityLimitPerWallet);
  if (walletClaimed !== null && perWallet.gt(0)) {
    if (ethers.BigNumber.from(walletClaimed).add(requested).gt(perWallet)) {
      return { ok: false, reason: "wallet-limit", message: "This wallet reached its mint limit." };
    }
  }

  return { ok: true };
}

/**
 * Builds the public-phase `claim` call from the contract ABI (tokenId 0).
 * The zero merkle root on-chain means no allowlist, so the proof is empty.
 */
export function buildPublicClaimRequest(
  claimer: string,
  condition: Pick<ClaimConditionLike, "currency" | "pricePerToken">,
  quantity = 1,
) {
  const pricePerToken = ethers.BigNumber.from(condition.pricePerToken);
  const currency =
    condition.currency && condition.currency !== ethers.constants.AddressZero
      ? condition.currency
      : NATIVE_CURRENCY_ADDRESS;

  return {
    args: [
      claimer,
      NFT_TOKEN_ID,
      quantity,
      currency,
      pricePerToken,
      {
        proof: [] as string[],
        quantityLimitPerWallet: 0,
        pricePerToken: 0,
        currency: ethers.constants.AddressZero,
      },
      "0x",
    ] as const,
    value: pricePerToken.mul(quantity),
  };
}

const CLAIM_ERROR_MESSAGES: Record<string, string> = {
  DropClaimExceedLimit: "This wallet reached its mint limit.",
  DropClaimExceedMaxSupply: "This collection is minted out.",
  DropClaimInvalidTokenPrice: "The mint price changed. Refresh the page and try again.",
  DropClaimNotStarted: "The mint has not started yet.",
  DropExceedMaxSupply: "This collection is minted out.",
  DropNoActiveCondition: "No active mint phase right now.",
  CurrencyTransferLibFailedNativeTransfer: "Not enough ETH to cover the mint price and gas.",
};

export function describeNftMintError(error: unknown): string {
  const err = error as {
    code?: string | number;
    reason?: string;
    message?: string;
    data?: unknown;
    error?: { data?: unknown; message?: string };
  } | null;

  if (!err) return "Mint failed.";

  if (err.code === "ACTION_REJECTED" || err.code === 4001) {
    return "Transaction rejected in your wallet.";
  }
  if (err.code === "INSUFFICIENT_FUNDS") {
    return "Not enough ETH to cover the mint price and gas.";
  }

  const revertData = err.error?.data ?? err.data;
  if (typeof revertData === "string" && revertData.startsWith("0x") && revertData.length >= 10) {
    try {
      const parsed = nftInterface.parseError(revertData);
      if (parsed?.name) {
        return CLAIM_ERROR_MESSAGES[parsed.name] ?? parsed.name;
      }
    } catch {
      /* not a known contract error */
    }
  }

  const reason = err.reason || err.error?.message || err.message;
  if (reason && !/user rejected|denied transaction/i.test(reason)) {
    return decodeRpcError(err);
  }
  if (reason && /user rejected|denied transaction/i.test(reason)) {
    return "Transaction rejected in your wallet.";
  }
  return "Mint failed. Please try again.";
}
