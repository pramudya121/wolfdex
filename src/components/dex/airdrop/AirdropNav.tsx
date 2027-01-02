import { Gem, ListChecks, Lock, Trophy, type LucideIcon } from "lucide-react";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";

export type AirdropTab = "quest" | "leaderboard" | "point-nft";

const TABS: readonly { value: AirdropTab; label: string; icon: LucideIcon }[] = [
  { value: "quest", label: "Daily quest", icon: ListChecks },
  { value: "leaderboard", label: "Leaderboard", icon: Trophy },
  { value: "point-nft", label: "Point NFT", icon: Gem },
];

interface AirdropNavProps {
  isOgHolder: boolean;
}

export function AirdropNav({ isOgHolder }: AirdropNavProps) {
  return (
    <TabsList
      aria-label="Airdrop sections"
      className="grid h-auto w-full grid-cols-3 gap-1.5 rounded-2xl border border-wolf-border/50 bg-wolf-surface/50 p-1.5 shadow-none sm:inline-grid sm:w-auto sm:gap-2 sm:p-2"
    >
      {TABS.map(({ value, label, icon: Icon }) => {
        const locked = value === "point-nft" && !isOgHolder;
        return (
          <TabsTrigger
            key={value}
            value={value}
            title={locked ? "Visible to OG Passport holders" : undefined}
            className="group relative flex flex-col items-center justify-center gap-1 rounded-xl border border-transparent px-2 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-wolf-surface-hover/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-wolf-gold/60 focus-visible:ring-offset-2 focus-visible:ring-offset-wolf-dark data-[state=active]:border-wolf-border/60 data-[state=active]:bg-wolf-surface data-[state=active]:text-foreground data-[state=active]:shadow-none sm:flex-row sm:gap-2 sm:px-5 sm:py-2.5 sm:text-sm"
          >
            <span className="relative inline-flex">
              <Icon
                aria-hidden="true"
                className="size-4 transition-colors group-data-[state=active]:text-wolf-gold"
              />
              {locked ? (
                <Lock
                  aria-hidden="true"
                  className="absolute -right-1.5 -top-1.5 size-2.5 text-wolf-gold"
                />
              ) : null}
            </span>
            <span>{label}</span>
            {locked ? <span className="sr-only"> (holders only)</span> : null}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-4 bottom-0 h-0.5 rounded-full bg-gradient-to-r from-wolf-pink to-wolf-gold opacity-0 transition-opacity group-data-[state=active]:opacity-100"
            />
          </TabsTrigger>
        );
      })}
    </TabsList>
  );
}
