import { createFileRoute } from "@tanstack/react-router";
import LaunchpadControlsView from "@/components/launchpad/LaunchpadControlsView";

export const Route = createFileRoute("/launchpad_/controls")({
  head: () => ({
    meta: [
      { title: "Launchpad Controls | WOLFDEX" },
      {
        name: "description",
        content:
          "Manage the launchpad factory, fee manager, referrals, LP locker, and anti-bot contracts.",
      },
    ],
  }),
  component: LaunchpadControlsView,
});
