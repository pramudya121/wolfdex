import { Copy } from "lucide-react";
import { toast } from "sonner";
import { useDexContext } from "@/context/DexContext";
import { useReferralState } from "@/hooks/useLaunchpad";
import { isZeroAddress, type CurveDetail } from "@/lib/launchpad/chain";
import { fmtEth, shortAddress } from "@/lib/launchpad/format";
import { Stat, secondaryButtonClass } from "./ui";

export default function CurveReferralCard({ detail }: { detail: CurveDetail }) {
  const { wallet } = useDexContext();
  const account = wallet.address;
  const { data: referral } = useReferralState(account);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const referralLink =
    account && origin ? `${origin}/launchpad/${detail.token}?ref=${account}` : null;

  const referredBy =
    referral?.referrer && !isZeroAddress(referral.referrer)
      ? shortAddress(referral.referrer)
      : "No referrer";
  const referralCount =
    referral?.referredCount === null || referral?.referredCount === undefined
      ? "—"
      : String(referral.referredCount);

  const copyLink = async () => {
    if (!referralLink) return;
    try {
      await navigator.clipboard.writeText(referralLink);
      toast.success("Referral link copied");
    } catch {
      toast.error("Could not copy to clipboard");
    }
  };

  return (
    <section aria-labelledby="referral-title" className="wolf-card rounded-2xl p-4 min-w-0">
      <h2 id="referral-title" className="font-bold">
        Referral program
      </h2>
      <p className="text-xs text-muted-foreground mt-1">
        Earn {referral?.feeBps ?? "—"} bps of platform trade fees from every wallet you bring.
      </p>

      {referralLink ? (
        <div className="flex items-center gap-2 mt-3">
          <code className="flex-1 min-w-0 truncate rounded-lg bg-wolf-surface px-3 py-2 text-xs font-mono">
            {referralLink}
          </code>
          <button
            type="button"
            aria-label="Copy referral link"
            onClick={() => void copyLink()}
            className={secondaryButtonClass}
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground mt-3">
          Connect your wallet to get your referral link.
        </p>
      )}

      <dl className="grid grid-cols-3 gap-2 mt-4">
        <Stat label="Referred by" value={referredBy} />
        <Stat label="Earnings" value={fmtEth(referral?.earnings ?? null, 4)} />
        <Stat label="Referrals" value={referralCount} />
      </dl>
    </section>
  );
}
