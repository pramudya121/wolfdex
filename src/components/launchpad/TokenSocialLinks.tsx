import { ArrowUpRight } from "lucide-react";
import {
  normalizeLaunchpadSocialLinks,
  type LaunchpadSocialLinks as SocialLinks,
} from "@/lib/launchpad/socialLinks";

const LABELS: Record<keyof SocialLinks, string> = {
  website: "Website",
  x: "X / Twitter",
  telegram: "Telegram",
  discord: "Discord",
  instagram: "Instagram",
};

export default function TokenSocialLinks({ links }: { links?: unknown }) {
  let safeLinks: SocialLinks;
  try {
    safeLinks = normalizeLaunchpadSocialLinks(links);
  } catch {
    return null;
  }

  const entries = Object.entries(safeLinks) as Array<[keyof SocialLinks, string]>;
  if (entries.length === 0) return null;

  return (
    <nav
      aria-label="Token website and social profiles"
      className="mt-4 border-t border-wolf-border/40 pt-3"
    >
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Creator links
      </p>
      <ul className="flex flex-wrap gap-2">
        {entries.map(([field, href]) => (
          <li key={field}>
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${LABELS[field]} (opens in a new tab)`}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-wolf-border/50 bg-wolf-surface px-3 py-2 text-xs font-medium text-foreground transition-colors hover:border-wolf-pink/50 hover:text-wolf-pink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wolf-pink"
            >
              {LABELS[field]}
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
