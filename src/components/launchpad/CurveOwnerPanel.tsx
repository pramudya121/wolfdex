import { useState, type FormEvent, type ReactNode } from "react";
import { ethers } from "ethers";
import { Settings2 } from "lucide-react";
import { toast } from "sonner";
import { BONDING_CURVE_ABI } from "@/config/launchpadAbis";
import { useDexContext } from "@/context/DexContext";
import { useContractWrite } from "@/hooks/useContractWrite";
import type { CurveDetail } from "@/lib/launchpad/chain";
import {
  fmtEth,
  parseEthInput,
  parseWholeNumber,
  sameAddress,
  shortAddress,
} from "@/lib/launchpad/format";
import OwnershipControls from "./OwnershipControls";
import {
  Field,
  Notice,
  Panel,
  Stat,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "./ui";

interface CurveOwnerPanelProps {
  detail: CurveDetail;
  onChanged: () => void;
}

function SubSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      aria-labelledby={id}
      className="space-y-4 pt-5 border-t border-wolf-border/30 first:border-t-0 first:pt-0"
    >
      <h3 id={id} className="text-sm font-semibold">
        {title}
      </h3>
      {children}
    </section>
  );
}

export default function CurveOwnerPanel({ detail, onChanged }: CurveOwnerPanelProps) {
  const { wallet } = useDexContext();
  const account = wallet.address;
  const isCreator = sameAddress(detail.creator, account);
  const isCurveOwner = sameAddress(detail.curveOwner, account);
  const { pending, run } = useContractWrite(detail.curve, BONDING_CURVE_ABI, onChanged);

  const [fees, setFees] = useState({ protocol: "", creator: "" });
  const [recipient, setRecipient] = useState("");
  const [antiSnipe, setAntiSnipe] = useState({
    maxBuyEth: "",
    maxBuyPerWallet: "",
    durationSeconds: "",
    cooldownSeconds: "",
  });

  const submitFees = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const protocolBps = parseWholeNumber(fees.protocol);
    const creatorBps = parseWholeNumber(fees.creator);
    if (protocolBps === null || creatorBps === null) {
      toast.error("Fees must be whole basis-point values");
      return;
    }
    if (detail.maxFeeBps !== null && protocolBps + creatorBps > detail.maxFeeBps) {
      toast.error(`Total fees cannot exceed ${detail.maxFeeBps} bps`);
      return;
    }
    void run("fees", "Update fees", (curve) => curve.setFees(protocolBps, creatorBps)).then(
      (ok) => {
        if (ok) setFees({ protocol: "", creator: "" });
      },
    );
  };

  const submitRecipient = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ethers.utils.isAddress(recipient)) {
      toast.error("Enter a valid recipient address");
      return;
    }
    void run("recipient", "Update fee recipient", (curve) => curve.setFeeRecipient(recipient)).then(
      (ok) => {
        if (ok) setRecipient("");
      },
    );
  };

  const submitAntiSnipe = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const maxBuy = parseEthInput(antiSnipe.maxBuyEth);
    const maxBuyPerWallet = parseEthInput(antiSnipe.maxBuyPerWallet);
    const duration = parseWholeNumber(antiSnipe.durationSeconds);
    const cooldown = parseWholeNumber(antiSnipe.cooldownSeconds);
    if (!maxBuy || !maxBuyPerWallet || duration === null || cooldown === null) {
      toast.error("Enter ETH limits and whole-second durations");
      return;
    }
    void run("anti-snipe", "Update anti-snipe", (curve) =>
      curve.setAntiSnipeConfig(maxBuy, maxBuyPerWallet, duration, cooldown),
    );
  };

  const hasCreatorFee =
    detail.accumulatedCreatorFee !== null && !detail.accumulatedCreatorFee.isZero();
  const canGraduate = !detail.graduated && detail.graduationReady === true;

  return (
    <Panel
      title="Curve management"
      description="Creator fees, graduation, and curve owner controls"
      icon={<Settings2 className="h-5 w-5 text-wolf-pink" />}
    >
      <div className="space-y-6">
        <SubSection id="migration-heading" title="Graduation">
          <p className="text-sm text-muted-foreground">
            {detail.graduated
              ? `Graduated to the AMM pair ${shortAddress(detail.pair)}.`
              : detail.graduationReady
                ? "The curve is ready. Anyone can graduate it to the AMM."
                : "Graduation opens when the curve reaches its target."}
          </p>
          {canGraduate && (
            <button
              type="button"
              disabled={pending !== null}
              onClick={() => void run("graduate", "Graduate token", (curve) => curve.graduate())}
              className={primaryButtonClass}
            >
              {pending === "graduate" ? "Graduating…" : "Graduate to AMM"}
            </button>
          )}
        </SubSection>

        {isCreator && (
          <SubSection id="creator-heading" title="Creator">
            <dl className="grid grid-cols-2 gap-3">
              <Stat label="Pending creator fees" value={fmtEth(detail.accumulatedCreatorFee)} />
              <Stat
                label="Creator fee rate"
                value={
                  detail.creatorFeeBps === null
                    ? "Unavailable"
                    : `${(detail.creatorFeeBps / 100).toFixed(2)}%`
                }
              />
            </dl>
            <button
              type="button"
              disabled={!hasCreatorFee || pending !== null}
              onClick={() =>
                void run("claim", "Claim creator fees", (curve) => curve.claimCreatorFee())
              }
              className={primaryButtonClass}
            >
              {pending === "claim" ? "Claiming…" : "Claim creator fees"}
            </button>
          </SubSection>
        )}

        {isCurveOwner && (
          <>
            <SubSection id="migration-owner-heading" title="Migration recovery">
              <div className="flex flex-wrap gap-2">
                {detail.migrationInProgress && (
                  <button
                    type="button"
                    disabled={pending !== null}
                    onClick={() =>
                      void run("retry", "Retry migration", (curve) => curve.retryMigration())
                    }
                    className={secondaryButtonClass}
                  >
                    Retry migration
                  </button>
                )}
                {!detail.graduated && (
                  <button
                    type="button"
                    disabled={pending !== null}
                    onClick={() =>
                      void run("force", "Force graduate", (curve) => curve.forceGraduate())
                    }
                    className={secondaryButtonClass}
                  >
                    Force graduate
                  </button>
                )}
              </div>
            </SubSection>

            <SubSection id="pause-heading" title="Trading state">
              <button
                type="button"
                disabled={pending !== null || detail.paused === null}
                onClick={() =>
                  void run(
                    detail.paused ? "unpause" : "pause",
                    detail.paused ? "Unpause curve" : "Pause curve",
                    (curve) => (detail.paused ? curve.unpause() : curve.pause()),
                  )
                }
                className={secondaryButtonClass}
              >
                {detail.paused ? "Unpause trading" : "Pause trading"}
              </button>
            </SubSection>

            <SubSection id="fees-heading" title="Fees">
              <form onSubmit={submitFees} className="grid sm:grid-cols-2 gap-3">
                <Field
                  id="fee-protocol"
                  label="Protocol fee (bps)"
                  hint={`Current ${detail.protocolFeeBps}`}
                >
                  <input
                    id="fee-protocol"
                    inputMode="numeric"
                    value={fees.protocol}
                    onChange={(event) =>
                      setFees((prev) => ({ ...prev, protocol: event.target.value }))
                    }
                    placeholder={String(detail.protocolFeeBps)}
                    className={inputClass}
                  />
                </Field>
                <Field
                  id="fee-creator"
                  label="Creator fee (bps)"
                  hint={`Current ${detail.creatorFeeBps}`}
                >
                  <input
                    id="fee-creator"
                    inputMode="numeric"
                    value={fees.creator}
                    onChange={(event) =>
                      setFees((prev) => ({ ...prev, creator: event.target.value }))
                    }
                    placeholder={String(detail.creatorFeeBps)}
                    className={inputClass}
                  />
                </Field>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={pending !== null}
                    className={secondaryButtonClass}
                  >
                    {pending === "fees" ? "Saving…" : "Update fees"}
                  </button>
                </div>
              </form>
              <form onSubmit={submitRecipient} className="space-y-3">
                <Field
                  id="curve-recipient"
                  label="Fee recipient"
                  hint={`Current ${shortAddress(detail.feeRecipient)}`}
                >
                  <input
                    id="curve-recipient"
                    value={recipient}
                    onChange={(event) => setRecipient(event.target.value.trim())}
                    placeholder="0x…"
                    autoComplete="off"
                    spellCheck={false}
                    className={inputClass}
                  />
                </Field>
                <button type="submit" disabled={pending !== null} className={secondaryButtonClass}>
                  {pending === "recipient" ? "Saving…" : "Update recipient"}
                </button>
              </form>
            </SubSection>

            <SubSection id="anti-snipe-heading" title="Anti-snipe configuration">
              <form onSubmit={submitAntiSnipe} className="grid sm:grid-cols-2 gap-3">
                <Field id="antisnipe-max-buy" label="Max buy per tx (ETH)">
                  <input
                    id="antisnipe-max-buy"
                    inputMode="decimal"
                    value={antiSnipe.maxBuyEth}
                    onChange={(event) =>
                      setAntiSnipe((prev) => ({ ...prev, maxBuyEth: event.target.value }))
                    }
                    placeholder="0.0"
                    className={inputClass}
                  />
                </Field>
                <Field id="antisnipe-max-wallet" label="Max per wallet (ETH)">
                  <input
                    id="antisnipe-max-wallet"
                    inputMode="decimal"
                    value={antiSnipe.maxBuyPerWallet}
                    onChange={(event) =>
                      setAntiSnipe((prev) => ({ ...prev, maxBuyPerWallet: event.target.value }))
                    }
                    placeholder="0.0"
                    className={inputClass}
                  />
                </Field>
                <Field id="antisnipe-duration" label="Window (seconds)">
                  <input
                    id="antisnipe-duration"
                    inputMode="numeric"
                    value={antiSnipe.durationSeconds}
                    onChange={(event) =>
                      setAntiSnipe((prev) => ({ ...prev, durationSeconds: event.target.value }))
                    }
                    placeholder={String(detail.antiSnipeDuration ?? 0)}
                    className={inputClass}
                  />
                </Field>
                <Field id="antisnipe-cooldown" label="Cooldown (seconds)">
                  <input
                    id="antisnipe-cooldown"
                    inputMode="numeric"
                    value={antiSnipe.cooldownSeconds}
                    onChange={(event) =>
                      setAntiSnipe((prev) => ({ ...prev, cooldownSeconds: event.target.value }))
                    }
                    placeholder={String(detail.cooldownSeconds ?? 0)}
                    className={inputClass}
                  />
                </Field>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={pending !== null}
                    className={secondaryButtonClass}
                  >
                    {pending === "anti-snipe" ? "Saving…" : "Update anti-snipe"}
                  </button>
                </div>
              </form>
            </SubSection>

            <SubSection id="curve-ownership-heading" title="Curve ownership">
              <OwnershipControls
                idPrefix="curve-owner"
                contractLabel="this bonding curve"
                address={detail.curve}
                abi={BONDING_CURVE_ABI}
                owner={detail.curveOwner}
                onChanged={onChanged}
              />
            </SubSection>
          </>
        )}

        {!isCreator && !isCurveOwner && (
          <Notice>Creator and curve-owner controls appear here for their wallets.</Notice>
        )}
      </div>
    </Panel>
  );
}
