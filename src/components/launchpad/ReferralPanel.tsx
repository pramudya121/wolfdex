import { useState, type FormEvent } from "react";
import { ethers } from "ethers";
import { Users } from "lucide-react";
import { toast } from "sonner";
import { CONTRACTS } from "@/config/contracts";
import { REFERRAL_SYSTEM_ABI } from "@/config/launchpadAbis";
import { useDexContext } from "@/context/DexContext";
import { useContractWrite } from "@/hooks/useContractWrite";
import { useReferralState } from "@/hooks/useLaunchpad";
import { isZeroAddress } from "@/lib/launchpad/chain";
import {
  fmtEth,
  fmtPercentFromBps,
  parseEthInput,
  parseWholeNumber,
  sameAddress,
  shortAddress,
} from "@/lib/launchpad/format";
import OwnershipControls from "./OwnershipControls";
import { Field, Notice, Panel, Stat, inputClass, secondaryButtonClass } from "./ui";

export default function ReferralPanel() {
  const { wallet } = useDexContext();
  const account = wallet.address;
  const { data: state, mutate } = useReferralState(account);
  const isOwner = sameAddress(state?.owner, account);
  const hasReferrer = !!state?.referrer && !isZeroAddress(state.referrer);
  const { pending, run } = useContractWrite(
    CONTRACTS.REFERRAL_SYSTEM,
    REFERRAL_SYSTEM_ABI,
    () => void mutate(),
  );

  const [referrer, setReferrer] = useState("");
  const [feeBps, setFeeBps] = useState("");
  const [feeManager, setFeeManager] = useState("");
  const [payout, setPayout] = useState({ user: "", amount: "" });

  const submitRegister = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ethers.utils.isAddress(referrer)) {
      toast.error("Enter a valid referrer address");
      return;
    }
    if (account && sameAddress(referrer, account)) {
      toast.error("You cannot refer yourself");
      return;
    }
    void run("register", "Register referrer", (contract) =>
      contract.registerReferral(referrer),
    ).then((ok) => {
      if (ok) setReferrer("");
    });
  };

  const submitFeeBps = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const bps = parseWholeNumber(feeBps);
    if (bps === null) {
      toast.error("Enter the referral fee in basis points");
      return;
    }
    void run("fee-bps", "Update referral fee", (contract) => contract.setReferralFeeBps(bps)).then(
      (ok) => {
        if (ok) setFeeBps("");
      },
    );
  };

  const submitFeeManager = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ethers.utils.isAddress(feeManager)) {
      toast.error("Enter a valid fee manager address");
      return;
    }
    void run("fee-manager", "Update fee manager", (contract) =>
      contract.setFeeManager(feeManager),
    ).then((ok) => {
      if (ok) setFeeManager("");
    });
  };

  const submitPayout = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const amount = parseEthInput(payout.amount);
    if (!ethers.utils.isAddress(payout.user) || !amount) {
      toast.error("Enter a valid user address and amount");
      return;
    }
    void run("payout", "Pay referral", (contract) =>
      contract.payReferral(payout.user, amount, { value: amount }),
    ).then((ok) => {
      if (ok) setPayout({ user: "", amount: "" });
    });
  };

  return (
    <div className="space-y-6">
      <Panel
        title="Your referral"
        description="Register a referrer and track your referral earnings"
        icon={<Users className="h-5 w-5 text-wolf-pink" />}
      >
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          <Stat label="Referral fee" value={fmtPercentFromBps(state?.feeBps)} />
          <Stat
            label="Your referrer"
            value={hasReferrer ? shortAddress(state?.referrer) : "None"}
          />
          <Stat
            label="Your earnings"
            value={account ? fmtEth(state?.earnings ?? null) : "Connect wallet"}
          />
          <Stat
            label="Users referred"
            value={
              state?.referredCount === null || state?.referredCount === undefined
                ? "—"
                : String(state.referredCount)
            }
          />
        </dl>

        {!account && <Notice>Connect your wallet to register a referrer.</Notice>}
        {account && hasReferrer && (
          <Notice tone="success">Your referrer is already set and cannot be changed.</Notice>
        )}
        {account && !hasReferrer && (
          <form onSubmit={submitRegister} className="grid sm:grid-cols-[1fr_auto] gap-3 items-end">
            <Field id="referrer-address" label="Referrer address">
              <input
                id="referrer-address"
                value={referrer}
                onChange={(event) => setReferrer(event.target.value.trim())}
                placeholder="0x…"
                autoComplete="off"
                spellCheck={false}
                className={inputClass}
              />
            </Field>
            <button type="submit" disabled={pending !== null} className={secondaryButtonClass}>
              {pending === "register" ? "Registering…" : "Register referrer"}
            </button>
          </form>
        )}
      </Panel>

      <Panel title="Referral settings" description="Owner-only fee and payout controls">
        {!isOwner ? (
          <Notice>
            Connect the referral system owner wallet to change fees, the fee manager, or send manual
            payouts.
          </Notice>
        ) : (
          <div className="space-y-6">
            <form onSubmit={submitFeeBps} className="grid sm:grid-cols-[1fr_auto] gap-3 items-end">
              <Field
                id="referral-bps"
                label="Referral fee (bps)"
                hint={`Current ${state?.feeBps ?? "—"} bps`}
              >
                <input
                  id="referral-bps"
                  inputMode="numeric"
                  value={feeBps}
                  onChange={(event) => setFeeBps(event.target.value)}
                  placeholder="0"
                  className={inputClass}
                />
              </Field>
              <button type="submit" disabled={pending !== null} className={secondaryButtonClass}>
                {pending === "fee-bps" ? "Saving…" : "Update fee"}
              </button>
            </form>

            <form
              onSubmit={submitFeeManager}
              className="grid sm:grid-cols-[1fr_auto] gap-3 items-end"
            >
              <Field
                id="referral-fee-manager"
                label="Fee manager address"
                hint={`Current ${shortAddress(state?.feeManager)}`}
              >
                <input
                  id="referral-fee-manager"
                  value={feeManager}
                  onChange={(event) => setFeeManager(event.target.value.trim())}
                  placeholder="0x…"
                  autoComplete="off"
                  spellCheck={false}
                  className={inputClass}
                />
              </Field>
              <button type="submit" disabled={pending !== null} className={secondaryButtonClass}>
                {pending === "fee-manager" ? "Saving…" : "Update"}
              </button>
            </form>

            <form onSubmit={submitPayout} className="grid sm:grid-cols-2 gap-3">
              <Field id="payout-user" label="Referrer to pay">
                <input
                  id="payout-user"
                  value={payout.user}
                  onChange={(event) =>
                    setPayout((prev) => ({ ...prev, user: event.target.value.trim() }))
                  }
                  placeholder="0x…"
                  autoComplete="off"
                  spellCheck={false}
                  className={inputClass}
                />
              </Field>
              <Field id="payout-amount" label="Amount (ETH)">
                <input
                  id="payout-amount"
                  inputMode="decimal"
                  value={payout.amount}
                  onChange={(event) =>
                    setPayout((prev) => ({ ...prev, amount: event.target.value }))
                  }
                  placeholder="0.0"
                  className={inputClass}
                />
              </Field>
              <div className="sm:col-span-2">
                <button type="submit" disabled={pending !== null} className={secondaryButtonClass}>
                  {pending === "payout" ? "Paying…" : "Pay referral"}
                </button>
              </div>
            </form>

            <OwnershipControls
              idPrefix="referral-owner"
              contractLabel="the referral system"
              address={CONTRACTS.REFERRAL_SYSTEM}
              abi={REFERRAL_SYSTEM_ABI}
              owner={state?.owner}
              onChanged={() => void mutate()}
            />
          </div>
        )}
      </Panel>
    </div>
  );
}
