import { createFileRoute } from "@tanstack/react-router";
import AirdropView from "@/components/dex/AirdropView";

export const Route = createFileRoute("/airdrop")({
  head: () => ({
    meta: [
      { title: "Airdrop — Daily Tasks | WolfDex" },
      {
        name: "description",
        content:
          "Complete daily on-chain tasks on WolfDex — swap, liquidity, farming, casino, and domains — to earn airdrop points.",
      },
      { property: "og:title", content: "WolfDex Airdrop — Daily Tasks" },
      {
        property: "og:description",
        content: "Five daily on-chain tasks. Stack points toward the WOLFDEX airdrop.",
      },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AirdropPage,
});

function AirdropPage() {
  return (
    <div className="pt-8 pb-16">
      <AirdropView />
    </div>
  );
}
