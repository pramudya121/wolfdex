import { createFileRoute } from "@tanstack/react-router";
import LaunchTokenDetailView from "@/components/launchpad/LaunchTokenDetailView";

export const Route = createFileRoute("/launchpad_/$address")({
  validateSearch: (search: Record<string, unknown>) => ({
    initialBuy: typeof search.initialBuy === "string" ? search.initialBuy : "",
  }),
  head: () => ({
    meta: [
      { title: "Bonding Curve Token | WOLFDEX" },
      {
        name: "description",
        content:
          "Trade a launchpad token on its bonding curve and follow its graduation to the AMM.",
      },
    ],
  }),
  component: LaunchTokenRoute,
});

function LaunchTokenRoute() {
  const { address } = Route.useParams();
  const { initialBuy } = Route.useSearch();
  return <LaunchTokenDetailView address={address} initialBuyAmount={initialBuy} />;
}
