import { Link } from "@tanstack/react-router";
import { Copy, ExternalLink, Share2, Star } from "lucide-react";
import { toast } from "sonner";
import type { CurveDetail } from "@/lib/launchpad/chain";
import { explorerAddressUrl, shortAddress } from "@/lib/launchpad/format";
import { nowSeconds, timeAgo } from "@/lib/launchpad/activity";
import { Badge, TokenLogoImage, secondaryButtonClass } from "./ui";

async function copyToClipboard(value: string, message: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(message);
  } catch {
    toast.error("Could not copy to clipboard");
  }
}

export default function CurveHeader({
  detail,
  logo,
  isWatched = false,
  onToggleWatch,
}: {
  detail: CurveDetail;
  logo: string;
  isWatched?: boolean;
  onToggleWatch?: () => void;
}) {
  const symbol = detail.symbol ?? "TOKEN";
  const statusLabel = detail.graduated
    ? "Graduated"
    : detail.graduationReady
      ? "Ready to graduate"
      : "Bonding curve";
  const tokenAge = detail.launchTime ? timeAgo(detail.launchTime, nowSeconds()) : null;

  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-center min-w-0">
      <TokenLogoImage
        src={logo}
        alt={`${symbol} logo`}
        loading="eager"
        className="w-16 h-16 sm:w-18 sm:h-18 rounded-2xl object-cover bg-wolf-surface shrink-0"
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-black truncate">{detail.name ?? "Unknown token"}</h1>
          <span className="px-2 py-0.5 rounded-md text-xs font-mono font-semibold bg-wolf-surface border border-wolf-border/40 text-muted-foreground">
            {symbol}
          </span>
          <Badge tone={detail.graduated ? "graduated" : "live"}>{statusLabel}</Badge>
          {detail.paused && <Badge tone="warn">Trading paused</Badge>}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 font-mono">
            {shortAddress(detail.token)}
            <button
              type="button"
              aria-label="Copy token address"
              onClick={() => void copyToClipboard(detail.token, "Token address copied")}
              className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="font-sans">Copy address</span>
            </button>
          </span>
          <a
            href={explorerAddressUrl(detail.creator)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 hover:text-foreground"
          >
            Creator <span className="font-mono">{shortAddress(detail.creator)}</span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
          {tokenAge && <span>Launched {tokenAge}</span>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 shrink-0">
        {onToggleWatch && (
          <button
            type="button"
            aria-pressed={isWatched}
            aria-label={
              isWatched ? `Remove ${symbol} from watchlist` : `Add ${symbol} to watchlist`
            }
            onClick={onToggleWatch}
            className={`${secondaryButtonClass} inline-flex items-center gap-1.5`}
          >
            <Star
              className={`h-4 w-4 ${isWatched ? "fill-wolf-pink text-wolf-pink" : ""}`}
              aria-hidden="true"
            />
            <span>{isWatched ? "Watching" : "Watch"}</span>
          </button>
        )}
        <button
          type="button"
          aria-label="Copy link to this token"
          onClick={() => void copyToClipboard(window.location.href, "Link copied")}
          className={secondaryButtonClass}
        >
          <Share2 className="h-4 w-4" aria-hidden="true" />
        </button>
        <a
          href={explorerAddressUrl(detail.token)}
          target="_blank"
          rel="noopener noreferrer"
          className={`${secondaryButtonClass} inline-flex items-center gap-1.5`}
        >
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          Explorer
        </a>
        {detail.graduated && (
          <Link
            to="/token/$address"
            params={{ address: detail.token }}
            className={secondaryButtonClass}
          >
            Trade on AMM
          </Link>
        )}
      </div>
    </header>
  );
}
