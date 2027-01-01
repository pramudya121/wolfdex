import { BadgeCheck, Check, Crown, ShieldCheck, Sparkles } from "lucide-react";
import { useDexContext } from "@/context/DexContext";
import { useNftMint } from "@/hooks/useNftMint";
import NftContractPanel from "./nft/NftContractPanel";
import NftMintPanel from "./nft/NftMintPanel";

const PASSPORT_IMAGE =
  "https://hebbkx1anhila5yf.public.blob.vercel-storage.com/WolfDex%20OG%20Passport.PNG-zDzcrxNAXuSZMlSGFb1nBVEJT6X6ai.png";

function formatCount(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed.toLocaleString("en-US") : value;
}

const benefits = [
  {
    title: "Enhanced airdrop",
    description:
      "Earn larger airdrop allocations and point multipliers across various DeFi activities on the LITVM mainnet.",
  },
  {
    title: "Verified OG status",
    description: "Show your verified early-supporter status throughout the WolfDex ecosystem.",
  },
];

export default function NftView() {
  const { wallet } = useDexContext();
  const { state, isLoading, isError, isMinting, mint } = useNftMint();

  return (
    <section
      className="mx-auto w-full max-w-6xl px-4 pb-12 pt-5 sm:px-6 sm:pt-8"
      aria-labelledby="nft-title"
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-wolf-border/50 pb-4">
        <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-wolf-cyan">
          <Sparkles aria-hidden="true" className="size-4" />
          WolfDex collectibles
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-wolf-border/70 bg-wolf-surface/60 px-3 py-1.5 text-xs font-medium text-muted-foreground">
          <span className="size-2 rounded-full bg-wolf-gold" aria-hidden="true" />
          Early supporter edition
        </span>
      </div>

      <div className="grid items-center gap-8 md:grid-cols-[1.02fr_0.98fr] md:gap-10 lg:gap-14">
        <div className="w-full">
          <figure className="wolf-nft-float overflow-hidden rounded-2xl border border-wolf-border/70 bg-wolf-dark p-2 sm:rounded-3xl sm:p-3">
            <img
              src={PASSPORT_IMAGE}
              alt="WolfDex OG Passport collectible artwork featuring the WolfDex wolf mascot and OG Passport title"
              className="block aspect-[1.5/1] w-full rounded-xl object-cover sm:rounded-2xl"
              fetchPriority="high"
            />
            <figcaption className="sr-only">
              The official WolfDex OG Passport early supporter NFT artwork.
            </figcaption>
          </figure>
          <div className="mt-3 flex items-center gap-2 px-1 text-xs font-medium text-muted-foreground">
            <ShieldCheck aria-hidden="true" className="size-4 text-wolf-gold" />
            Official WolfDex collection
          </div>
        </div>

        <div className="flex flex-col">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-wolf-cyan">
            Your place in the Wolf Pack
          </p>
          <h1
            id="nft-title"
            className="max-w-xl text-balance text-4xl font-extrabold leading-tight tracking-tight text-foreground sm:text-5xl"
          >
            WolfDex <span className="wolf-gradient-text">OG Passport</span>
          </h1>
          <p className="mt-3 text-base font-semibold text-wolf-cyan sm:text-lg">
            Official Early Supporter NFT
          </p>
          <p className="mt-4 max-w-xl text-sm leading-7 text-muted-foreground sm:text-base">
            A utility NFT celebrating the earliest supporters of the WolfDex ecosystem on LitVM.
            Hold your passport and secure your place in the Wolf Pack from the very beginning.
          </p>

          <div className="mt-6 grid grid-cols-2 divide-x divide-wolf-border/60 rounded-xl border border-wolf-border/60 bg-wolf-surface/50">
            <div className="flex items-center gap-3 p-4 sm:p-5">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-wolf-gold/10 text-wolf-gold">
                <Crown aria-hidden="true" className="size-5" />
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                  Minted supply
                </p>
                <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
                  {state
                    ? `${formatCount(state.supplyClaimed)} / ${formatCount(state.maxClaimableSupply)}`
                    : "1,000"}{" "}
                  <span className="text-xs font-medium text-muted-foreground">
                    {state ? "minted" : "NFTs"}
                  </span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 p-4 sm:p-5">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-wolf-cyan/10 text-wolf-cyan">
                <BadgeCheck aria-hidden="true" className="size-5" />
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                  Network
                </p>
                <p className="mt-1 text-base font-bold text-foreground">Base</p>
              </div>
            </div>
          </div>

          <NftMintPanel
            state={state}
            isLoading={isLoading}
            isError={isError}
            isMinting={isMinting}
            isConnected={wallet.isConnected}
            address={wallet.address}
            onMint={mint}
          />
        </div>
      </div>

      <NftContractPanel />

      <div className="mt-12 border-t border-wolf-border/50 pt-8 sm:mt-16 sm:pt-10">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-wolf-pink">
              Holder benefits
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              More than a collectible
            </h2>
          </div>
          <p className="max-w-sm text-sm leading-6 text-muted-foreground">
            An early mark of belonging, with perks designed for the WolfDex community.
          </p>
        </div>

        <ul className="grid gap-3 md:grid-cols-2" aria-label="Holder benefits">
          {benefits.map(({ title, description }) => (
            <li
              key={title}
              className="flex items-start gap-4 rounded-xl border border-wolf-border/60 bg-wolf-surface/40 p-5 transition-colors hover:border-wolf-cyan/35 hover:bg-wolf-surface/65 sm:p-6"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-wolf-cyan text-background">
                <Check aria-hidden="true" className="size-5" strokeWidth={3} />
              </span>
              <div>
                <h3 className="text-base font-bold text-foreground">{title}</h3>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
