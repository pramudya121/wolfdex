/**
 * Shared page-visibility config. Imported by both the client (navigation,
 * route gate, admin panel) and the server (signature check), so it must stay
 * free of server-only imports.
 */

export const DEX_PAGES = [
  { path: "/", label: "Home" },
  { path: "/launchpad", label: "Launchpad" },
  { path: "/swap", label: "Swap" },
  { path: "/liquidity", label: "Liquidity" },
  { path: "/pools", label: "Pools" },
  { path: "/farming", label: "Farming" },
  { path: "/casino", label: "Casino" },
  { path: "/portfolio", label: "Portfolio" },
  { path: "/faucet", label: "Faucet" },
  { path: "/ecosystem", label: "Ecosystem" },
  { path: "/nft", label: "NFT" },
  { path: "/domains", label: "Domains" },
  { path: "/airdrop", label: "Airdrop" },
  { path: "/docs", label: "Docs" },
] as const;

export type DexPagePath = (typeof DEX_PAGES)[number]["path"];

export const DEX_PAGE_PATHS: readonly DexPagePath[] = DEX_PAGES.map((page) => page.path);

/** Wallet allowed to manage page visibility in addition to the aggregator owner. */
export const PAGE_MANAGER_ADDRESS = "0x938b31bcc5fced235ebcbf776d443ae5080c56fa";

export function isPageManagerWallet(address: string | null | undefined): boolean {
  return !!address && address.toLowerCase() === PAGE_MANAGER_ADDRESS;
}

/** Message the manager wallet signs to change one page's visibility. */
export function buildPageVisibilityMessage(pageKey: string, hidden: boolean, timestamp: number) {
  return `WolfDex Admin\nSet page visibility: ${pageKey}\nHidden: ${hidden}\nTimestamp: ${timestamp}`;
}

/** Maps a URL pathname to its managed page (e.g. /launchpad/0xabc -> /launchpad). */
export function findPageKey(pathname: string): DexPagePath | undefined {
  return DEX_PAGES.find((page) =>
    page.path === "/"
      ? pathname === "/"
      : pathname === page.path || pathname.startsWith(`${page.path}/`),
  )?.path;
}

/**
 * Pages temporarily closed. Visitors see a "Soon" cover instead of the page;
 * only the page manager wallet (PAGE_MANAGER_ADDRESS) can open them. Each entry also covers its sub-routes.
 */
export const COMING_SOON_PATHS: readonly string[] = ["/launchpad", "/nft", "/airdrop"];

export function findComingSoonPath(pathname: string): string | undefined {
  return COMING_SOON_PATHS.find((path) => pathname === path || pathname.startsWith(`${path}/`));
}
