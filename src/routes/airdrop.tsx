import { createFileRoute, useNavigate } from "@tanstack/react-router";
import AirdropView from "@/components/dex/AirdropView";
import type { AirdropTab } from "@/components/dex/airdrop/AirdropNav";

interface AirdropSearch {
  tab?: AirdropTab;
}

function parseAirdropTab(value: unknown): AirdropTab | undefined {
  return value === "leaderboard" || value === "point-nft" ? value : undefined;
}

export const Route = createFileRoute("/airdrop")({
  validateSearch: (search: Record<string, unknown>): AirdropSearch => {
    const tab = parseAirdropTab(search.tab);
    return tab ? { tab } : {};
  },
  head: () => ({
    meta: [
      { title: "Airdrop — Daily Tasks & Point NFT | WolfDex" },
      {
        name: "description",
        content:
          "Complete daily on-chain tasks on WolfDex, climb the airdrop leaderboard, and track the holder-only Point NFT board — every OG Passport earns points every UTC day.",
      },
      { property: "og:title", content: "WolfDex Airdrop — Daily Tasks & Point NFT" },
      {
        property: "og:description",
        content:
          "Five daily on-chain tasks. Stack points toward the WOLFDEX airdrop, and watch your OG Passport earn NFT points every day.",
      },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AirdropPage,
});

function AirdropPage() {
  const { tab } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const activeTab: AirdropTab = tab ?? "quest";

  const handleTabChange = (next: AirdropTab) => {
    void navigate({
      search: (prev) => ({ ...prev, tab: next === "quest" ? undefined : next }),
      replace: true,
      resetScroll: false,
    });
  };

  return (
    <div className="pt-8 pb-16">
      <AirdropView activeTab={activeTab} onTabChange={handleTabChange} />
    </div>
  );
}
