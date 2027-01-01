import { describe, expect, it } from "bun:test";
import { ethers } from "ethers";
import {
  buildPublicClaimRequest,
  checkMintEligibility,
  formatMintPrice,
  nftInterface,
} from "../src/lib/nftMint";
import { NFT_CONTRACT_ADDRESS, NFT_TOKEN_ID } from "../src/config/nft";
import { NFT_ABI } from "../src/config/nftAbi";

const condition = {
  startTimestamp: 1_700_000_000,
  maxClaimableSupply: "1000",
  supplyClaimed: "22",
  quantityLimitPerWallet: "1",
  currency: "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE",
  pricePerToken: "1000000000000000",
};

describe("NFT mint eligibility", () => {
  it("allows a fresh wallet while the public phase is active", () => {
    expect(
      checkMintEligibility({
        nowSeconds: condition.startTimestamp + 10,
        condition,
        walletClaimed: "0",
        walletBalance: "0",
        quantity: 1,
      }),
    ).toEqual({ ok: true });
  });

  it("blocks minting before the start timestamp", () => {
    const result = checkMintEligibility({
      nowSeconds: condition.startTimestamp - 1,
      condition,
      walletClaimed: "0",
      walletBalance: "0",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("not-started");
  });

  it("blocks minting when supply is exhausted", () => {
    const result = checkMintEligibility({
      nowSeconds: condition.startTimestamp + 10,
      condition: { ...condition, supplyClaimed: "1000" },
      walletClaimed: "0",
      walletBalance: "0",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("sold-out");
  });

  it("blocks a wallet that already reached its limit or holds a passport", () => {
    const byClaim = checkMintEligibility({
      nowSeconds: condition.startTimestamp + 10,
      condition,
      walletClaimed: "1",
      walletBalance: "0",
    });
    expect(byClaim.ok).toBe(false);
    if (!byClaim.ok) expect(byClaim.reason).toBe("wallet-limit");

    const byBalance = checkMintEligibility({
      nowSeconds: condition.startTimestamp + 10,
      condition,
      walletClaimed: "0",
      walletBalance: "1",
    });
    expect(byBalance.ok).toBe(false);
    if (!byBalance.ok) expect(byBalance.reason).toBe("wallet-limit");
  });
});

describe("NFT public claim request", () => {
  it("encodes the ABI claim call with the native price as msg.value", () => {
    const claimer = "0x1111111111111111111111111111111111111111";
    const request = buildPublicClaimRequest(claimer, condition, 1);

    expect(request.value.toString()).toBe("1000000000000000");
    const data = nftInterface.encodeFunctionData("claim", [...request.args]);
    const decoded = nftInterface.decodeFunctionData("claim", data);
    expect(decoded._receiver).toBe(claimer);
    expect(decoded._tokenId.toNumber()).toBe(NFT_TOKEN_ID);
    expect(decoded._quantity.toNumber()).toBe(1);
    expect(decoded._currency).toBe(condition.currency);
    expect(decoded._pricePerToken.toString()).toBe(condition.pricePerToken);
    expect(decoded._allowlistProof.proof).toEqual([]);
  });

  it("ships the deployer contract ABI with a callable claim function", () => {
    expect(NFT_CONTRACT_ADDRESS).toMatch(/^0x[0-9a-fA-F]{40}$/);
    const claim = nftInterface.getFunction("claim");
    expect(claim.inputs).toHaveLength(7);
    expect(claim.stateMutability).toBe("payable");
    expect(Array.isArray(NFT_ABI)).toBe(true);
  });

  it("formats native prices in ETH", () => {
    expect(formatMintPrice(condition.pricePerToken, condition.currency)).toBe("0.001 ETH");
    expect(ethers.utils.formatEther(condition.pricePerToken)).toBe("0.001");
  });
});
