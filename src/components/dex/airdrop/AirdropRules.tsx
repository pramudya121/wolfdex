import { Link } from "@tanstack/react-router";
import { ArrowRight, Crown, Flame, ShieldCheck, Sparkles, Trophy } from "lucide-react";
import { AIRDROP_DAILY_POINTS, AIRDROP_TASKS } from "@/lib/airdrop";
import { OG_PASSPORT_POINT_MULTIPLIER, applyOgMultiplier } from "@/lib/ogPassport";

const OG_DAILY_MAX = applyOgMultiplier(AIRDROP_DAILY_POINTS, OG_PASSPORT_POINT_MULTIPLIER);

const RULES = [
  {
    icon: ShieldCheck,
    title: "Verified on-chain only",
    description:
      "Each claim requires a wallet signature and a successful user-facing transaction sent from your wallet on the same UTC day. Admin calls are excluded, and one transaction can prove only one task.",
  },
  {
    icon: Flame,
    title: "Daily reset & active streaks",
    description: `Tasks reset every day at 00:00 UTC for up to ${AIRDROP_DAILY_POINTS} base points/day (${OG_DAILY_MAX} with the OG Passport boost). Complete at least one verified task each UTC day to keep your streak active.`,
  },
  {
    icon: Trophy,
    title: "Leaderboard tie-breakers",
    description:
      "Rankings sort by lifetime verified points first (OG Passport boost included), then total active days, then earliest last claim timestamp, and finally wallet address.",
  },
] as const;

export function AirdropRules({ holderCount = 0 }: { holderCount?: number }) {
  return (
    <section aria-labelledby="airdrop-rules-heading" className="mt-14 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-wolf-cyan">
            <Sparkles aria-hidden="true" className="size-3.5" />
            How it works
          </p>
          <h2
            id="airdrop-rules-heading"
            className="mt-2 text-xl font-black tracking-tight sm:text-2xl"
          >
            Rules &amp; points breakdown
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {AIRDROP_TASKS.map((task) => (
            <span
              key={task.key}
              className="rounded-full border border-wolf-border/40 bg-wolf-surface/50 px-2.5 py-1 text-[11px] text-muted-foreground"
            >
              {task.label} <span className="font-bold text-wolf-gold">+{task.points}</span>
            </span>
          ))}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {RULES.map(({ icon: Icon, title, description }) => (
          <div key={title} className="wolf-card rounded-3xl p-5 sm:p-6">
            <span className="flex size-10 items-center justify-center rounded-xl border border-wolf-border/50 bg-wolf-surface/60 text-wolf-gold">
              <Icon aria-hidden="true" className="size-5" />
            </span>
            <h3 className="mt-4 font-bold text-foreground">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
          </div>
        ))}
      </div>

      <div className="wolf-glass wolf-gradient-border flex flex-col items-start justify-between gap-4 rounded-3xl p-5 sm:flex-row sm:items-center sm:p-6">
        <div className="flex items-start gap-3.5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl border border-wolf-gold/40 bg-wolf-gold/10 text-wolf-gold">
            <Crown aria-hidden="true" className="size-5" />
          </span>
          <div>
            <h3 className="font-bold text-foreground">
              WolfDex OG Passport holders get {OG_PASSPORT_POINT_MULTIPLIER}× points
            </h3>
            <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">
              Holding the official early-supporter NFT applies a permanent{" "}
              {OG_PASSPORT_POINT_MULTIPLIER}× multiplier to every airdrop point — past and future —
              updated live on the leaderboard. Minting the passport links your wallet to the boost
              automatically.
            </p>
            {holderCount > 0 ? (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-wolf-gold/40 bg-wolf-gold/10 px-2.5 py-1 text-[11px] font-bold text-wolf-gold">
                <Crown aria-hidden="true" className="size-3" />
                {holderCount} OG {holderCount === 1 ? "Passport holder" : "Passport holders"}{" "}
                boosting {OG_PASSPORT_POINT_MULTIPLIER}×
              </p>
            ) : null}
          </div>
        </div>
        <Link
          to="/nft"
          className="wolf-focus-ring inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-wolf-gold/40 bg-wolf-gold/10 px-4 py-2.5 text-xs font-bold text-wolf-gold transition-colors hover:bg-wolf-gold/20"
        >
          Mint OG Passport
          <ArrowRight aria-hidden="true" className="size-3.5" />
        </Link>
      </div>
    </section>
  );
}
