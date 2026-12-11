/** Pages that can be hidden from visitors, and the wallet allowed to manage them. */

export const DEX_PAGES = [
  { path: '/', label: 'Home' },
  { path: '/launchpad', label: 'Launchpad' },
  { path: '/swap', label: 'Swap' },
  { path: '/liquidity', label: 'Liquidity' },
  { path: '/pools', label: 'Pools' },
  { path: '/farming', label: 'Farming' },
  { path: '/casino', label: 'Casino' },
  { path: '/portfolio', label: 'Portfolio' },
  { path: '/faucet', label: 'Faucet' },
  { path: '/ecosystem', label: 'Ecosystem' },
  { path: '/domains', label: 'Domains' },
  { path: '/docs', label: 'Docs' },
] as const;

export type DexPagePath = (typeof DEX_PAGES)[number]['path'];

/** Wallet allowed to manage page visibility in addition to the aggregator owner. */
export const PAGE_MANAGER_ADDRESS = '0x938b31bcc5fced235ebcbf776d443ae5080c56fa';

export function isPageManagerWallet(address: string | null | undefined): boolean {
  return !!address && address.toLowerCase() === PAGE_MANAGER_ADDRESS;
}

/** Maps a URL pathname to its managed page (e.g. /launchpad/0xabc -> /launchpad). */
export function findPageKey(pathname: string): DexPagePath | undefined {
  return DEX_PAGES.find(page =>
    page.path === '/' ? pathname === '/' : pathname === page.path || pathname.startsWith(`${page.path}/`),
  )?.path;
}
