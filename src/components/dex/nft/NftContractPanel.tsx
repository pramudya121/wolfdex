import { useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { NFT_CHAIN, NFT_CONTRACT_ADDRESS, NFT_EXPLORER_URL, NFT_TOKEN_ID } from "@/config/nft";
import { NFT_ABI_ENTRY_COUNT, NFT_ABI_JSON } from "@/config/nftAbi";

function CopyButton({
  value,
  label,
  onCopied,
}: {
  value: string;
  label: string;
  onCopied?: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      onCopied?.();
      toast.success(`${label} copied`);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error(`Could not copy ${label.toLowerCase()}`);
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy ${label}`}
      className="wolf-focus-ring inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-wolf-border/70 bg-wolf-dark/50 px-3 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:border-wolf-cyan/50 hover:text-wolf-cyan"
    >
      {copied ? (
        <Check aria-hidden="true" className="size-3.5 text-wolf-green" strokeWidth={3} />
      ) : (
        <Copy aria-hidden="true" className="size-3.5" />
      )}
      {copied ? "Copied" : label}
    </button>
  );
}

const CONTRACT_FACTS: { label: string; value: string }[] = [
  { label: "Collection", value: "WOLFDEX OG PASSPORT (WOLFDEX)" },
  { label: "Token standard", value: "ERC-1155" },
  { label: "Edition ID", value: String(NFT_TOKEN_ID) },
  { label: "Network", value: `${NFT_CHAIN.chainName} · Chain ID ${NFT_CHAIN.chainId}` },
];

export default function NftContractPanel() {
  const abiEntryCount = NFT_ABI_ENTRY_COUNT;

  return (
    <section
      aria-labelledby="nft-contract-title"
      className="mt-12 border-t border-wolf-border/50 pt-8 sm:mt-16 sm:pt-10"
    >
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-wolf-cyan">
            On-chain details
          </p>
          <h2
            id="nft-contract-title"
            className="mt-2 text-2xl font-bold tracking-tight text-foreground sm:text-3xl"
          >
            Contract &amp; ABI
          </h2>
        </div>
        <a
          href={NFT_EXPLORER_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="wolf-focus-ring inline-flex items-center gap-1.5 rounded-lg border border-wolf-border/70 bg-wolf-dark/50 px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-wolf-cyan/50 hover:text-wolf-cyan"
        >
          Open on BaseScan
          <ExternalLink aria-hidden="true" className="size-3.5" />
        </a>
      </div>

      <div className="wolf-card rounded-2xl p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Contract address
            </p>
            <p className="mt-1 break-all font-mono text-sm font-semibold text-foreground sm:text-base">
              {NFT_CONTRACT_ADDRESS}
            </p>
          </div>
          <CopyButton value={NFT_CONTRACT_ADDRESS} label="Address" />
        </div>

        <dl className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {CONTRACT_FACTS.map(({ label, value }) => (
            <div
              key={label}
              className="rounded-xl border border-wolf-border/50 bg-wolf-dark/40 px-4 py-3"
            >
              <dt className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                {label}
              </dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">{value}</dd>
            </div>
          ))}
        </dl>

        <details className="group mt-5 rounded-xl border border-wolf-border/60 bg-wolf-dark/40">
          <summary className="wolf-focus-ring flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-foreground marker:hidden">
            <span>
              Contract ABI{" "}
              <span className="font-normal text-muted-foreground">({abiEntryCount} entries)</span>
            </span>
            <span className="text-xs font-medium text-wolf-cyan group-open:hidden">Show ABI</span>
            <span className="hidden text-xs font-medium text-wolf-cyan group-open:inline">
              Hide ABI
            </span>
          </summary>
          <div className="border-t border-wolf-border/50 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                Full ABI used by the Mint button (<code className="font-mono">claim</code> on the
                contract) and for reading mint conditions.
              </p>
              <CopyButton value={NFT_ABI_JSON} label="ABI" />
            </div>
            <pre
              tabIndex={0}
              aria-label="WolfDex OG Passport contract ABI JSON"
              className="wolf-focus-ring max-h-80 overflow-auto rounded-lg border border-wolf-border/50 bg-wolf-dark p-3 font-mono text-[11px] leading-5 text-muted-foreground"
            >
              {NFT_ABI_JSON}
            </pre>
          </div>
        </details>
      </div>
    </section>
  );
}
