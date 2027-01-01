/**
 * WolfDex OG Passport NFT (ERC-1155 drop) — deployed on Base mainnet.
 * The DEX itself runs on LitVM LiteForge, so minting asks the wallet to switch
 * to Base for the claim transaction and switches back afterwards.
 */
export const NFT_CONTRACT_ADDRESS = "0x426Ad37Ded4499eC13E20fE09Ac337aD76e571eC";

/** Edition id of the OG Passport inside the ERC-1155 contract. */
export const NFT_TOKEN_ID = 0;

export const NFT_CHAIN = {
  chainId: 8453,
  chainIdHex: "0x2105",
  chainName: "Base",
  rpcUrl: "https://mainnet.base.org",
  symbol: "ETH",
  blockExplorer: "https://basescan.org",
} as const;

/** Thirdweb uses the canonical "native currency" placeholder address. */
export const NATIVE_CURRENCY_ADDRESS = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";

export const NFT_OPENSEA_URL = `https://opensea.io/item/base/${NFT_CONTRACT_ADDRESS}/${NFT_TOKEN_ID}`;
export const NFT_EXPLORER_URL = `${NFT_CHAIN.blockExplorer}/token/${NFT_CONTRACT_ADDRESS}`;

/** Display-only fallback when the on-chain supply read is unavailable. */
export const NFT_FALLBACK_SUPPLY = 1000;
