import { useCallback, useState } from "react";
import useSWR, { mutate as mutateSWR } from "swr";
import { ethers } from "ethers";
import { toast } from "sonner";
import { useDexContext } from "@/context/DexContext";
import { CHAIN_CONFIG } from "@/config/contracts";
import { NFT_CHAIN, NFT_CONTRACT_ADDRESS, NFT_TOKEN_ID } from "@/config/nft";
import { NFT_ABI } from "@/config/nftAbi";
import { AIRDROP_LEADERBOARD_KEY } from "@/hooks/useAirdropLeaderboard";
import { OG_PASSPORT_STATUS_KEY } from "@/hooks/useOgPassportStatus";
import { getWalletProvider, setChainSyncSuspended } from "@/hooks/useWallet";
import { openWalletModal } from "@/lib/openWallet";
import { recordOgPassportMint } from "@/lib/ogPassport.functions";
import {
  buildPublicClaimRequest,
  checkMintEligibility,
  describeNftMintError,
  fetchNftMintState,
  type NftMintState,
} from "@/lib/nftMint";

interface SwitchableChain {
  chainIdHex: string;
  chainName: string;
  rpcUrl: string;
  symbol: string;
  blockExplorer: string;
}

const LITVM_CHAIN: SwitchableChain = {
  chainIdHex: CHAIN_CONFIG.chainIdHex,
  chainName: CHAIN_CONFIG.chainName,
  rpcUrl: CHAIN_CONFIG.rpcUrl,
  symbol: CHAIN_CONFIG.symbol,
  blockExplorer: CHAIN_CONFIG.blockExplorer,
};

const BASE_CHAIN: SwitchableChain = {
  chainIdHex: NFT_CHAIN.chainIdHex,
  chainName: NFT_CHAIN.chainName,
  rpcUrl: NFT_CHAIN.rpcUrl,
  symbol: NFT_CHAIN.symbol,
  blockExplorer: NFT_CHAIN.blockExplorer,
};

interface InjectedEthereum {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

async function switchWalletTo(ethereum: InjectedEthereum, chain: SwitchableChain): Promise<void> {
  try {
    const currentHex = (await ethereum.request({ method: "eth_chainId" })) as string;
    if (currentHex?.toLowerCase() === chain.chainIdHex.toLowerCase()) return;
  } catch {
    /* fall through and ask the wallet */
  }

  try {
    await ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: chain.chainIdHex }],
    });
  } catch (error) {
    const { code, message: rawMessage } = error as { code?: number; message?: string };
    const message = String(rawMessage ?? "").toLowerCase();
    const unknownChain =
      code === 4902 ||
      code === -32603 ||
      message.includes("unrecognized chain") ||
      message.includes("not added") ||
      message.includes("unknown chain");
    if (!unknownChain) throw error;
    await ethereum.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: chain.chainIdHex,
          chainName: chain.chainName,
          rpcUrls: [chain.rpcUrl],
          nativeCurrency: { name: chain.symbol, symbol: chain.symbol, decimals: 18 },
          blockExplorerUrls: [chain.blockExplorer],
        },
      ],
    });
  }
}

export function useNftMint() {
  const { wallet } = useDexContext();
  const [isMinting, setIsMinting] = useState(false);

  const swr = useSWR<NftMintState>(
    ["nft:mint-state", wallet.address ?? "guest"],
    () => fetchNftMintState(wallet.address),
    {
      refreshInterval: 30_000,
      revalidateOnFocus: true,
      shouldRetryOnError: false,
    },
  );

  const mint = useCallback(
    async (quantity = 1) => {
      if (isMinting) return;

      const requestedQuantity = Number.isFinite(quantity) ? Math.max(1, Math.floor(quantity)) : 1;

      if (!wallet.isConnected || !wallet.address || !wallet.walletType) {
        toast.info("Connect your wallet to mint the WolfDex OG Passport");
        openWalletModal();
        return;
      }

      const ethereum = getWalletProvider(wallet.walletType) as InjectedEthereum | null;
      if (!ethereum) {
        toast.error("Wallet not detected", {
          description: "Reconnect your wallet from the header, then try minting again.",
        });
        return;
      }

      setIsMinting(true);
      setChainSyncSuspended(true);
      const toastId = toast.loading("Switching to Base…", {
        description: "Approve the network switch in your wallet.",
      });

      try {
        await switchWalletTo(ethereum, BASE_CHAIN);
        toast.loading("Preparing mint…", {
          id: toastId,
          description: "Confirm the transaction in your wallet.",
        });

        const provider = new ethers.providers.Web3Provider(ethereum);
        const signer = provider.getSigner();
        const claimer = await signer.getAddress();
        const contract = new ethers.Contract(NFT_CONTRACT_ADDRESS, NFT_ABI, signer);

        const conditionId = await contract.getActiveClaimConditionId(NFT_TOKEN_ID);
        const condition = await contract.getClaimConditionById(NFT_TOKEN_ID, conditionId);
        const alreadyClaimed = await contract.getSupplyClaimedByWallet(
          NFT_TOKEN_ID,
          conditionId,
          claimer,
        );
        const balance = await contract.balanceOf(claimer, NFT_TOKEN_ID);

        const eligibility = checkMintEligibility({
          nowSeconds: Math.floor(Date.now() / 1000),
          condition: {
            startTimestamp: Number(condition.startTimestamp),
            maxClaimableSupply: condition.maxClaimableSupply.toString(),
            supplyClaimed: condition.supplyClaimed.toString(),
            quantityLimitPerWallet: condition.quantityLimitPerWallet.toString(),
            currency: condition.currency,
            pricePerToken: condition.pricePerToken.toString(),
          },
          walletClaimed: alreadyClaimed.toString(),
          walletBalance: balance.toString(),
          quantity: requestedQuantity,
        });
        if (!eligibility.ok) throw new Error(eligibility.message);

        const request = buildPublicClaimRequest(
          claimer,
          {
            currency: condition.currency,
            pricePerToken: condition.pricePerToken.toString(),
          },
          requestedQuantity,
        );

        const tx: ethers.ContractTransaction = await contract.claim(...request.args, {
          value: request.value,
        });

        toast.loading("Mint submitted", {
          id: toastId,
          description: "Waiting for Base to confirm the transaction…",
        });

        const receipt = await tx.wait();
        if (receipt.status === 0) throw new Error("The mint transaction reverted on-chain.");

        toast.loading("Saving OG Passport boost…", {
          id: toastId,
          description: "Linking your passport to the 1.25× airdrop multiplier.",
        });

        // Server re-verifies the Base receipt and holder balance before saving.
        const saved = await recordOgPassportMint({
          data: { wallet: claimer, txHash: receipt.transactionHash },
        }).catch(() => ({
          status: "unavailable" as const,
          message: "Could not save the holder boost right now.",
        }));
        const boostSaved = saved.status === "recorded" || saved.status === "already-holder";
        if (boostSaved) {
          void mutateSWR(
            (key) =>
              Array.isArray(key) &&
              (key[0] === OG_PASSPORT_STATUS_KEY || key[0] === AIRDROP_LEADERBOARD_KEY),
          );
        }

        const mintedText =
          requestedQuantity > 1
            ? `Your ${requestedQuantity} passports are now in your wallet on Base.`
            : "Your passport is now in your wallet on Base.";
        const boostText = boostSaved
          ? " Your 1.25× airdrop point boost is active."
          : " Your 1.25× airdrop boost will sync automatically shortly.";

        toast.success("WolfDex OG Passport minted", {
          id: toastId,
          description: `${mintedText}${boostText}`,
          action: {
            label: "View TX",
            onClick: () =>
              window.open(
                `${NFT_CHAIN.blockExplorer}/tx/${receipt.transactionHash}`,
                "_blank",
                "noopener,noreferrer",
              ),
          },
        });
      } catch (error) {
        toast.error("Mint failed", {
          id: toastId,
          description: describeNftMintError(error),
        });
      } finally {
        let returnedToLitvm = false;
        try {
          await switchWalletTo(ethereum, LITVM_CHAIN);
          returnedToLitvm = true;
        } catch {
          /* wallet declined switching back — keep going */
        }
        setChainSyncSuspended(false);
        if (returnedToLitvm) wallet.connect(wallet.walletType).catch(() => {});
        await swr.mutate();
        setIsMinting(false);
      }
    },
    [isMinting, wallet, swr],
  );

  return {
    state: swr.data,
    isLoading: swr.isLoading,
    isError: Boolean(swr.error),
    isMinting,
    mint,
    refresh: swr.mutate,
  };
}
