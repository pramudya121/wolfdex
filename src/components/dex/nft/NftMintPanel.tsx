import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, Check, Clock, Gem, Loader2 } from "lucide-react";
import { NFT_CHAIN, NFT_EXPLORER_URL, NFT_OPENSEA_URL } from "@/config/nft";
import { formatMintTotal, type NftMintState } from "@/lib/nftMint";

interface NftMintPanelProps {
  state: NftMintState | undefined;
  isLoading: boolean;
  isError: boolean;
  isMinting: boolean;
  isConnected: boolean;
  address: string | null;
  onMint: (quantity: number) => void;
}

/** Hard ceiling for one transaction, on top of the live on-chain per-wallet limit. */
const MAX_QUANTITY_PER_TX = 5;

function formatCount(value: string | undefined) {
  if (value === undefined) return "—";
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed.toLocaleString("en-US") : value;
}

function splitPriceLabel(label: string | undefined) {
  if (!label) return { amount: "—", symbol: "" };
  const [amount, ...rest] = label.split(" ");
  return { amount, symbol: rest.join(" ") };
}

function formatPercent(progress: number) {
  if (progress > 0 && progress < 10) return progress.toFixed(1);
  return String(Math.round(progress));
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
  const [quantity, setQuantity] = useState(1);

  const nowSeconds = Math.floor(Date.now() / 1000);
  const maxSupply = state ? Number(state.maxClaimableSupply) : 0;
  const claimed = state ? Number(state.supplyClaimed) : 0;
  const perWalletLimit = state ? Number(state.quantityLimitPerWallet) : 0;
  const walletClaimed = state?.walletClaimed ? Number(state.walletClaimed) : 0;
  const walletBalance = state?.walletBalance ? Number(state.walletBalance) : 0;

  const remaining = Math.max(0, maxSupply - claimed);
  const progress = state && maxSupply > 0 ? Math.min(100, (claimed / maxSupply) * 100) : 0;

  const chainLimit = perWalletLimit > 0 ? perWalletLimit : MAX_QUANTITY_PER_TX;
  const walletRoom = Math.max(0, chainLimit - walletClaimed);
  const supplyRoom = Math.max(1, remaining);
  const maxQuantity = state
    ? Math.max(1, Math.min(MAX_QUANTITY_PER_TX, chainLimit, walletRoom, supplyRoom))
    : 1;
  const selectedQuantity = Math.min(quantity, maxQuantity);

  const soldOut = Boolean(state) && maxSupply > 0 && claimed >= maxSupply;
  const notStarted = state !== undefined && state.startTimestamp > nowSeconds;
  const alreadyMinted =
    isConnected && (walletBalance > 0 || (perWalletLimit > 0 && walletClaimed >= perWalletLimit));

  const price = splitPriceLabel(state?.priceLabel);
  const totalLabel = state ? formatMintTotal(state, selectedQuantity) : "—";

  let buttonLabel = state ? `Mint ${selectedQuantity} for ${totalLabel}` : "Mint OG Passport";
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

  let footnote = `Mint is confirmed by your wallet on ${NFT_CHAIN.chainName}`;
  if (isLoading && !state) {
    footnote = "Loading live mint data…";
  } else if (isError && !state) {
    footnote = "Live mint data unavailable right now. You can still try minting from your wallet.";
  }

  return (
    <div className="mt-5">
      <div className="rounded-3xl border border-wolf-border/70 bg-wolf-surface/60 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Mint price
            </p>
            <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2">
              <span className="text-3xl font-bold leading-none tracking-tight tabular-nums text-foreground sm:text-4xl">
                {price.amount}
              </span>
              {price.symbol ? (
                <span className="text-lg font-semibold text-foreground/70">{price.symbol}</span>
              ) : null}
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              per passport · plus network gas
            </p>
          </div>
          <span
            aria-hidden="true"
            className="flex size-11 shrink-0 items-center justify-center rounded-full border border-wolf-border/70 bg-wolf-dark/50 text-foreground/80"
          >
            <Gem className="size-5" strokeWidth={1.75} />
          </span>
        </div>

        <div className="mt-5 rounded-2xl border border-wolf-border/60 bg-wolf-dark/40 p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-foreground">Collection supply</p>
            <p className="text-sm tabular-nums">
              <span className="font-bold text-foreground">
                {state ? formatCount(state.supplyClaimed) : "—"}
              </span>
              <span className="text-muted-foreground">
                {" / "}
                {state ? formatCount(state.maxClaimableSupply) : "—"}
              </span>
            </p>
          </div>
          <div
            role="progressbar"
            aria-label="OG Passport collection mint progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress)}
            className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-wolf-border/40"
          >
            <div
              className="wolf-mint-gradient h-full rounded-full transition-[width] duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-3 text-xs tabular-nums text-muted-foreground">
            <span>{state ? `${remaining.toLocaleString("en-US")} remaining` : "Loading supply…"}</span>
            <span>{state ? `${formatPercent(progress)}% minted` : "—"}</span>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-foreground">Quantity</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Up to {maxQuantity} per transaction
            </p>
          </div>
          <div
            role="group"
            aria-label="Mint quantity"
            className="flex items-center rounded-full border border-wolf-border/70 bg-wolf-dark/50 p-1"
          >
            <button
              type="button"
              onClick={() => setQuantity(Math.max(1, selectedQuantity - 1))}
              disabled={disabled || selectedQuantity <= 1}
              aria-label="Decrease quantity"
              className="wolf-focus-ring flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-wolf-surface-hover hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-muted-foreground"
            >
              <ArrowDownRight aria-hidden="true" className="size-4" />
            </button>
            <span
              aria-live="polite"
              aria-atomic="true"
              className="min-w-7 text-center text-base font-bold tabular-nums text-foreground"
            >
              {selectedQuantity}
            </span>
            <button
              type="button"
              onClick={() => setQuantity(Math.min(maxQuantity, selectedQuantity + 1))}
              disabled={disabled || selectedQuantity >= maxQuantity}
              aria-label="Increase quantity"
              className="wolf-focus-ring flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-wolf-surface-hover hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-muted-foreground"
            >
              <ArrowUpRight aria-hidden="true" className="size-4" />
            </button>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-wolf-border/50 pt-4">
          <span className="text-sm text-muted-foreground">Total</span>
          <span className="text-sm font-bold tabular-nums text-foreground">{totalLabel}</span>
        </div>

        <button
          type="button"
          onClick={() => onMint(selectedQuantity)}
          disabled={disabled}
          aria-busy={isMinting}
          className="wolf-mint-gradient wolf-focus-ring mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-2xl px-5 py-3.5 text-sm font-semibold tracking-tight text-primary-foreground transition-[transform,box-shadow,opacity] duration-200 sm:text-base"
        >
          {isMinting ? (
            <Loader2 aria-hidden="true" className="size-5 animate-spin" />
          ) : alreadyMinted ? (
            <Check aria-hidden="true" className="size-5" strokeWidth={3} />
          ) : (
            <Gem aria-hidden="true" className="size-5" />
          )}
          {buttonLabel}
        </button>

        <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
          <Clock aria-hidden="true" className="size-3.5 shrink-0" />
          {footnote}
        </p>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1">
        {isConnected && address ? (
          <p className="text-xs text-muted-foreground">Connected as {shortAddress(address)}</p>
        ) : null}
        <div className="ml-auto flex items-center gap-4 text-xs font-medium">
          <a
            href={NFT_OPENSEA_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="View the WolfDex OG Passport on OpenSea (opens in a new tab)"
            className="wolf-focus-ring inline-flex items-center gap-1 text-muted-foreground transition-colors hover:text-wolf-cyan"
          >
            OpenSea
            <ArrowUpRight aria-hidden="true" className="size-3.5" />
          </a>
          <a
            href={NFT_EXPLORER_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="View the OG Passport contract on BaseScan (opens in a new tab)"
            className="wolf-focus-ring inline-flex items-center gap-1 text-muted-foreground transition-colors hover:text-wolf-cyan"
          >
            BaseScan
            <ArrowUpRight aria-hidden="true" className="size-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}
