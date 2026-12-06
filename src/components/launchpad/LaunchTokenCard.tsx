import { Link } from '@tanstack/react-router';
import type { LaunchTokenSummary } from '@/lib/launchpad/chain';
import { fmtEth, shortAddress } from '@/lib/launchpad/format';
import { Badge, FALLBACK_TOKEN_LOGO, ProgressBar, Stat, secondaryButtonClass } from './ui';

interface LaunchTokenCardProps {
  token: LaunchTokenSummary;
  registryLogo: string | null;
}

export default function LaunchTokenCard({ token, registryLogo }: LaunchTokenCardProps) {
  const statusLabel = token.graduated ? 'Graduated' : token.graduationReady ? 'Ready to graduate' : 'Bonding';

  return (
    <article className="wolf-card rounded-2xl p-4 flex flex-col gap-4 min-w-0">
      <div className="flex items-start gap-3 min-w-0">
        <img
          src={registryLogo || FALLBACK_TOKEN_LOGO}
          alt={`${token.symbol ?? 'Token'} logo`}
          loading="lazy"
          className="w-14 h-14 rounded-xl object-cover bg-wolf-surface shrink-0"
        />
        <div className="min-w-0 flex-1">
          <h3 className="font-bold truncate">{token.name ?? 'Unknown token'}</h3>
          <p className="text-xs text-muted-foreground font-mono truncate">
            {token.symbol ?? '—'} · {shortAddress(token.token)}
          </p>
          <div className="mt-1.5">
            <Badge tone={token.graduated ? 'graduated' : 'live'}>{statusLabel}</Badge>
          </div>
        </div>
      </div>

      <ProgressBar value={token.progress} label="Bonding progress" />

      <dl className="grid grid-cols-2 gap-3">
        <Stat label="Price" value={fmtEth(token.priceWei, 8)} />
        <Stat label="Raised" value={fmtEth(token.raisedWei, 4)} />
      </dl>

      <p className="text-[11px] text-muted-foreground font-mono truncate">Creator {shortAddress(token.creator)}</p>

      <div className="flex gap-2 mt-auto">
        <Link
          to="/launchpad/$address"
          params={{ address: token.token }}
          className="flex-1 text-center px-4 py-2.5 rounded-xl font-semibold bg-gradient-to-r from-wolf-red to-wolf-pink text-white transition-opacity hover:opacity-90"
        >
          Trade curve
        </Link>
        {token.graduated && (
          <Link to="/token/$address" params={{ address: token.token }} className={secondaryButtonClass}>
            AMM
          </Link>
        )}
      </div>
    </article>
  );
}
