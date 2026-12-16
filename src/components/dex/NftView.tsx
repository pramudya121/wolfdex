import { ArrowUpRight, BadgeCheck, Bolt, Crown, ShieldCheck, Sparkles, Ticket } from "lucide-react";

const PASSPORT_IMAGE =
  "https://hebbkx1anhila5yf.public.blob.vercel-storage.com/WolfDex%20OG%20Passport.PNG-zDzcrxNAXuSZMlSGFb1nBVEJT6X6ai.png";
const OPENSEA_URL = "https://opensea.io/item/base/0xc571e7dd11fe3c547f38062ab83defe1f36845b2/1";

const benefits = [
  {
    icon: Bolt,
    title: "Enhanced incentives",
    description: "Unlock boosted incentives and point multipliers across DeFi activities.",
  },
  {
    icon: Ticket,
    title: "Priority access",
    description: "Get first access to upcoming features, campaigns, and community events.",
  },
  {
    icon: BadgeCheck,
    title: "Verified OG status",
    description: "Show your verified early-supporter status throughout the WolfDex ecosystem.",
  },
];

export default function NftView() {
  return (
    <section className="mx-auto w-full max-w-7xl pb-10 pt-5 sm:pt-10" aria-labelledby="nft-title">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-2 rounded-full border border-wolf-cyan/25 bg-wolf-cyan/5 px-3.5 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-wolf-cyan">
          <Sparkles aria-hidden="true" className="size-4" />
          WolfDex collectibles
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-wolf-pink/30 bg-wolf-pink/10 px-3.5 py-2 text-xs font-semibold text-foreground">
          <span className="size-2 rounded-full bg-wolf-pink" aria-hidden="true" />
          Early supporter edition
        </span>
      </div>

      <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
        <div className="relative mx-auto w-full max-w-3xl">
          <div
            className="pointer-events-none absolute inset-8 rounded-[2rem] bg-wolf-cyan/10 blur-3xl"
            aria-hidden="true"
          />
          <figure className="wolf-float relative overflow-hidden rounded-2xl border border-wolf-cyan/30 bg-wolf-dark p-2 shadow-[0_24px_90px_-35px_oklch(0.75_0.15_200_/_70%)] sm:rounded-3xl sm:p-3">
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
          <div className="absolute -bottom-4 left-4 flex items-center gap-2 rounded-xl border border-wolf-gold/35 bg-background/95 px-3 py-2 text-xs font-semibold text-wolf-gold shadow-lg backdrop-blur sm:bottom-5 sm:left-5">
            <ShieldCheck aria-hidden="true" className="size-4" />
            Official collection
          </div>
        </div>

        <div className="flex flex-col">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.24em] text-wolf-cyan">
            Your place in the Wolf Pack
          </p>
          <h1
            id="nft-title"
            className="max-w-xl text-balance text-4xl font-black leading-[1.06] tracking-tight text-foreground sm:text-5xl xl:text-6xl"
          >
            WolfDex <span className="wolf-gradient-text">OG Passport</span>
          </h1>
          <p className="mt-4 text-lg font-semibold leading-relaxed text-wolf-cyan">
            Official Early Supporter NFT
          </p>
          <p className="mt-4 max-w-xl text-sm leading-7 text-muted-foreground sm:text-base">
            A utility NFT celebrating the earliest supporters of the WolfDex ecosystem on LitVM.
            Hold your passport and secure your place in the Wolf Pack from the very beginning.
          </p>

          <div className="mt-7 flex items-center gap-4 rounded-2xl border border-wolf-border/60 bg-wolf-surface/60 p-4 sm:p-5">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-wolf-gold/30 bg-wolf-gold/10 text-wolf-gold">
              <Crown aria-hidden="true" className="size-6" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
                Limited supply
              </p>
              <p className="mt-0.5 text-2xl font-black tabular-nums text-foreground">
                1,000 <span className="text-sm font-semibold text-muted-foreground">passports</span>
              </p>
            </div>
            <div className="ml-auto hidden border-l border-wolf-border/60 pl-4 text-right sm:block">
              <p className="text-xs text-muted-foreground">Network</p>
              <p className="mt-1 text-sm font-bold text-wolf-cyan">Base</p>
            </div>
          </div>

          <a
            href={OPENSEA_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Buy the WolfDex OG Passport on OpenSea (opens in a new tab)"
            className="wolf-shimmer-hover wolf-focus-ring mt-5 inline-flex min-h-14 items-center justify-center gap-2 rounded-xl border border-wolf-cyan/50 bg-wolf-cyan px-6 py-4 text-base font-black uppercase tracking-[0.12em] text-background shadow-[0_0_32px_-12px_oklch(0.75_0.15_200_/_85%)] transition-transform hover:-translate-y-0.5 hover:bg-wolf-cyan/90 sm:text-lg"
          >
            Buy on OpenSea
            <ArrowUpRight aria-hidden="true" className="size-5" />
          </a>
          <p className="mt-2 text-center text-xs text-muted-foreground">
            Opens the official OpenSea listing in a new tab.
          </p>
        </div>
      </div>

      <div className="mt-16 border-t border-wolf-border/50 pt-8 sm:mt-20 sm:pt-10">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-wolf-pink">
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

        <div className="grid gap-3 md:grid-cols-3">
          {benefits.map(({ icon: Icon, title, description }) => (
            <article
              key={title}
              className="group rounded-2xl border border-wolf-border/50 bg-wolf-surface/45 p-5 transition-colors hover:border-wolf-cyan/35 hover:bg-wolf-surface/75 sm:p-6"
            >
              <div className="mb-5 flex size-11 items-center justify-center rounded-xl border border-wolf-cyan/25 bg-wolf-cyan/10 text-wolf-cyan transition-transform group-hover:scale-105">
                <Icon aria-hidden="true" className="size-5" />
              </div>
              <h3 className="text-base font-bold text-foreground">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
            </article>
          ))}
        </div>

        <p className="mt-6 flex items-center justify-center gap-2 text-center text-sm font-medium text-wolf-gold">
          <Sparkles aria-hidden="true" className="size-4 shrink-0" />
          Limited supply. Secure your place as part of the Wolf Pack from the very beginning.
        </p>
      </div>
    </section>
  );
}
