import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { ethers } from 'ethers';
import { useCurveDetail } from '@/hooks/useLaunchpad';
import { useLaunchpadRegistry } from '@/hooks/useLaunchpadRegistry';
import { explorerAddressUrl, shortAddress } from '@/lib/launchpad/format';
import { decodeRpcError } from '@/lib/rpc';
import CurveOwnerPanel from './CurveOwnerPanel';
import CurveStatsPanel from './CurveStatsPanel';
import CurveTradePanel from './CurveTradePanel';
import TokenHoldingsPanel from './TokenHoldingsPanel';
import { Badge, FALLBACK_TOKEN_LOGO, Notice, Skeleton, secondaryButtonClass } from './ui';

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="relative max-w-6xl mx-auto px-4 pt-6 pb-20">
      <nav aria-label="Breadcrumb" className="mb-6 text-sm">
        <Link to="/launchpad" className="text-muted-foreground hover:text-wolf-pink transition-colors">
          ← Launchpad
        </Link>
      </nav>
      {children}
    </div>
  );
}

export default function LaunchTokenDetailView({ address }: { address: string }) {
  const isValidAddress = ethers.utils.isAddress(address);
  const { data: detail, error, isLoading, mutate } = useCurveDetail(isValidAddress ? address : undefined);
  const { tokens: registryTokens } = useLaunchpadRegistry();

  if (!isValidAddress) {
    return (
      <Shell>
        <Notice tone="warn">This is not a valid token address.</Notice>
      </Shell>
    );
  }

  if (isLoading) {
    return (
      <Shell>
        <div className="grid gap-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-96" />
        </div>
      </Shell>
    );
  }

  if (error) {
    return (
      <Shell>
        <Notice tone="error">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{decodeRpcError(error)}</span>
            <button type="button" onClick={() => void mutate()} className={secondaryButtonClass}>
              Retry
            </button>
          </div>
        </Notice>
      </Shell>
    );
  }

  if (!detail) {
    return (
      <Shell>
        <Notice tone="warn">This token is not registered with the launchpad factory.</Notice>
      </Shell>
    );
  }

  const logo =
    registryTokens.find((r) => r.address.toLowerCase() === detail.token.toLowerCase())?.logo_url ?? FALLBACK_TOKEN_LOGO;
  const statusLabel = detail.graduated ? 'Graduated' : detail.graduationReady ? 'Ready to graduate' : 'Bonding curve';
  const refresh = () => void mutate();

  return (
    <Shell>
      <header className="flex flex-col sm:flex-row sm:items-center gap-5 mb-8 min-w-0">
        <img
          src={logo}
          alt={`${detail.symbol ?? 'Token'} logo`}
          className="w-16 h-16 rounded-2xl object-cover bg-wolf-surface shrink-0"
        />
        <div className="min-w-0 flex-1">
          <h1 className="text-3xl font-black truncate">
            {detail.name ?? 'Unknown token'}{' '}
            <span className="text-muted-foreground font-mono text-xl">{detail.symbol ?? ''}</span>
          </h1>
          <div className="flex flex-wrap gap-2 mt-2">
            <Badge tone={detail.graduated ? 'graduated' : 'live'}>{statusLabel}</Badge>
            {detail.paused && <Badge tone="warn">Trading paused</Badge>}
            {detail.antiSnipeActive && <Badge tone="warn">Anti-snipe active</Badge>}
            <Badge>{detail.tradingEnabled ? 'Token trading enabled' : 'Token trading not enabled'}</Badge>
          </div>
          <p className="text-xs text-muted-foreground font-mono mt-2 break-all">
            Token {detail.token} · Curve {shortAddress(detail.curve)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <a
            href={explorerAddressUrl(detail.token)}
            target="_blank"
            rel="noopener noreferrer"
            className={secondaryButtonClass}
          >
            Explorer
          </a>
          {detail.graduated && (
            <Link to="/token/$address" params={{ address: detail.token }} className={secondaryButtonClass}>
              Trade on AMM
            </Link>
          )}
        </div>
      </header>

      <div className="grid lg:grid-cols-5 gap-6 items-start">
        <div className="lg:col-span-3 space-y-6 min-w-0">
          <CurveStatsPanel detail={detail} />
          <CurveOwnerPanel detail={detail} onChanged={refresh} />
          <TokenHoldingsPanel detail={detail} onChanged={refresh} />
        </div>
        <div className="lg:col-span-2 lg:sticky lg:top-24 min-w-0">
          <CurveTradePanel detail={detail} onTraded={refresh} />
        </div>
      </div>
    </Shell>
  );
}
