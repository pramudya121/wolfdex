import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useLaunchpadAdmin } from "@/hooks/useLaunchpadAdmin";
import AntiBotPanel from "./AntiBotPanel";
import FactoryAdminPanel from "./FactoryAdminPanel";
import FeeManagerPanel from "./FeeManagerPanel";
import LpLockerPanel from "./LpLockerPanel";
import ReferralPanel from "./ReferralPanel";

const TABS = [
  { id: "factory", label: "Factory" },
  { id: "fees", label: "Fee manager" },
  { id: "referrals", label: "Referrals" },
  { id: "lp-locker", label: "LP locker" },
  { id: "anti-bot", label: "Anti-bot" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export default function LaunchpadControlsView() {
  const [tab, setTab] = useState<TabId>("factory");
  const { access, isAdmin } = useLaunchpadAdmin();
  const allowedTabs = TABS.filter((option) => access[option.id]);
  const activeTab = access[tab] ? tab : allowedTabs[0]?.id;

  if (!isAdmin) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Link to="/launchpad" className="text-sm text-muted-foreground hover:text-foreground">
          ← Launchpad
        </Link>
        <p className="mt-6 text-sm text-muted-foreground">
          Controls are unavailable for this wallet.
        </p>
      </main>
    );
  }

  return (
    <div className="relative max-w-6xl mx-auto px-4 pt-6 pb-20">
      <nav aria-label="Breadcrumb" className="mb-6 text-sm">
        <Link
          to="/launchpad"
          className="text-muted-foreground hover:text-wolf-pink transition-colors"
        >
          ← Launchpad
        </Link>
      </nav>

      <header className="mb-8 max-w-2xl">
        <h1 className="text-4xl font-black wolf-gradient-text mb-2">Launchpad controls</h1>
        <p className="text-muted-foreground">
          Inspect every launchpad management contract. Owner-only actions appear when the connected
          wallet is that contract&apos;s owner.
        </p>
      </header>

      <div role="tablist" aria-label="Launchpad contracts" className="flex flex-wrap gap-2 mb-6">
        {allowedTabs.map((option) => (
          <button
            key={option.id}
            id={`tab-${option.id}`}
            type="button"
            role="tab"
            aria-selected={activeTab === option.id}
            aria-controls="launchpad-controls-panel"
            onClick={() => setTab(option.id)}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
              activeTab === option.id
                ? "bg-wolf-red/20 text-foreground border border-wolf-red/40"
                : "bg-wolf-surface text-muted-foreground border border-wolf-border/40 hover:text-foreground"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="launchpad-controls-panel" aria-labelledby={`tab-${activeTab}`}>
        {activeTab === "factory" && <FactoryAdminPanel />}
        {activeTab === "fees" && <FeeManagerPanel />}
        {activeTab === "referrals" && <ReferralPanel />}
        {activeTab === "lp-locker" && <LpLockerPanel />}
        {activeTab === "anti-bot" && <AntiBotPanel />}
      </div>
    </div>
  );
}
