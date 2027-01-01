import { ArrowUpRight, Check, Loader2, Wallet } from "lucide-react";
import { NFT_CHAIN, NFT_EXPLORER_URL, NFT_OPENSEA_URL } from "@/config/nft";
import type { NftMintState } from "@/lib/nftMint";

interface NftMintPanelProps {
  state: NftMintState | undefined;
  isLoading: boolean;
  isError: boolean;
  isMinting: boolean;
  isConnected: boolean;
  address: string | null;
  onMint: () => void;
}

function formatCount(value: string | undefined) {
  if (value === undefined) return "—";
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed.toLocaleString("en-US") : value;
}

function shortAddress(address: string) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export default function NftMintPanel({
  state,
  isLoading,
  isError,
  isMinting,
  isConnected,
  address,
  onMint,
}: NftMintPanelProps) {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const maxSupply = state ? Number(state.maxClaimableSupply) : 0;
  const claimed = state ? Number(state.supplyClaimed) : 0;
  const perWalletLimit = state ? Number(state.quantityLimitPerWallet) : 0;
  const walletClaimed = state?.walletClaimed ? Number(state.walletClaimed) : 0;
  const walletBalance = state?.walletBalance ? Number(state.walletBalance) : 0;

  const soldOut = Boolean(state) && maxSupply > 0 && claimed >= maxSupply;
  const notStarted = state !== undefined && state.startTimestamp > nowSeconds;
  const alreadyMinted =
    isConnected && (walletBalance > 0 || (perWalletLimit > 0 && walletClaimed >= perWalletLimit));
  const progress = state && maxSupply > 0 ? Math.min(100, (claimed / maxSupply) * 100) : 0;

  let buttonLabel = state ? `Mint for ${state.priceLabel}` : "Mint OG Passport";
  let disabled = false;

  if (isMinting) {
    buttonLabel = "Minting…";
    disabled = true;
  } else if (alreadyMinted) {
    buttonLabel = "Already minted";
    disabled = true;
  } else if (soldOut) {
    buttonLabel = "Minted out";
    disabled = true;
  } else if (notStarted) {
    buttonLabel = "Mint not started";
    disabled = true;
  } else if (!isConnected) {
    buttonLabel = "Connect wallet to mint";
  }

  return (
    <div className="mt-5 rounded-2xl border border-wolf-border/70 bg-wolf-surface/60 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-wolf-cyan">
          <span className="size-2 rounded-full bg-wolf-green" aria-hidden="true" />
          Public mint on {NFT_CHAIN.chainName}
        </p>
        <span className="rounded-full border border-wolf-border/70 bg-wolf-dark/60 px-3 py-1 text-xs font-semibold tabular-nums text-wolf-gold">
          {state?.priceLabel ?? "—"}
        </span>
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-wolf-border/50 bg-wolf-dark/40 px-2 py-3">
          <dt className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            Price
          </dt>
          <dd className="mt-1 text-sm font-bold tabular-nums text-foreground">
            {state?.priceLabel ?? "—"}
          </dd>
        </div>
        <div className="rounded-lg border border-wolf-border/50 bg-wolf-dark/40 px-2 py-3">
          <dt className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            Limit
          </dt>
          <dd className="mt-1 text-sm font-bold tabular-nums text-foreground">
            {state ? `${formatCount(state.quantityLimitPerWallet)} / wallet` : "—"}
          </dd>
        </div>
        <div className="rounded-lg border border-wolf-border/50 bg-wolf-dark/40 px-2 py-3">
          <dt className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            Minted
          </dt>
          <dd className="mt-1 text-sm font-bold tabular-nums text-foreground">
            {formatCount(state?.supplyClaimed)} / {formatCount(state?.maxClaimableSupply)}
          </dd>
        </div>
      </dl>

      <div className="mt-4">
        <div
          role="progressbar"
          aria-label="OG Passport mint progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
          className="h-1.5 w-full overflow-hidden rounded-full bg-wolf-dark"
        >
          <div
            className="h-full rounded-full bg-wolf-cyan transition-[width] duration-500"
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {isLoading && !state
            ? "Loading live mint data…"
            : isError && !state
              ? "Live mint data unavailable right now. You can still try minting from your wallet."
              : state
                ? `${formatCount(state.supplyClaimed)} of ${formatCount(state.maxClaimableSupply)} passports claimed`
                : "Live mint data unavailable."}
        </p>
      </div>

      <button
        type="button"
        onClick={onMint}
        disabled={disabled}
        aria-busy={isMinting}
        className="wolf-focus-ring mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-wolf-cyan px-6 py-3 text-sm font-bold uppercase tracking-[0.1em] text-background transition-colors hover:bg-wolf-cyan/90 disabled:cursor-not-allowed disabled:opacity-60 sm:text-base"
      >
        {isMinting ? (
          <Loader2 aria-hidden="true" className="size-5 animate-spin" />
        ) : alreadyMinted ? (
          <Check aria-hidden="true" className="size-5" strokeWidth={3} />
        ) : (
          <Wallet aria-hidden="true" className="size-5" />
        )}
        {buttonLabel}
      </button>

      <p className="mt-2 text-center text-xs text-muted-foreground">
        {isConnected && address
          ? `Connected as ${shortAddress(address)}. Minting runs on ${NFT_CHAIN.chainName}; your wallet will switch networks automatically.`
          : `Connect your wallet, then approve the switch to ${NFT_CHAIN.chainName} to mint.`}
      </p>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-2 border-t border-wolf-border/50 pt-4">
        <a
          href={NFT_OPENSEA_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`View the WolfDex OG Passport on OpenSea (opens in a new tab)`}
          className="wolf-focus-ring inline-flex items-center gap-1.5 rounded-lg border border-wolf-border/70 bg-wolf-dark/50 px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-wolf-cyan/50 hover:text-wolf-cyan"
        >
          View on OpenSea
          <ArrowUpRight aria-hidden="true" className="size-4" />
        </a>
        <a
          href={NFT_EXPLORER_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`View the OG Passport contract on BaseScan (opens in a new tab)`}
          className="wolf-focus-ring inline-flex items-center gap-1.5 rounded-lg border border-wolf-border/70 bg-wolf-dark/50 px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-wolf-cyan/50 hover:text-wolf-cyan"
        >
          View on BaseScan
          <ArrowUpRight aria-hidden="true" className="size-4" />
        </a>
      </div>
    </div>
  );
}
