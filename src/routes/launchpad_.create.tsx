import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import CreateTokenPanel from "@/components/launchpad/CreateTokenPanel";

export const Route = createFileRoute("/launchpad_/create")({
  head: () => ({
    meta: [
      { title: "Launch a Token — WOLFDEX" },
      { name: "description", content: "Create a token on the WOLFDEX bonding-curve launchpad." },
    ],
  }),
  component: LaunchTokenCreatePage,
});

function LaunchTokenCreatePage() {
  return (
    <main className="mx-auto max-w-7xl px-4 pb-16 pt-6">
      <Link
        to="/launchpad"
        className="mb-6 inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to launchpad
      </Link>
      <CreateTokenPanel />
    </main>
  );
}
