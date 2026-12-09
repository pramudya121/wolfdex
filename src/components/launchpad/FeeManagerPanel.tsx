import { useState, type FormEvent } from "react";
import { ethers } from "ethers";
import { Wallet } from "lucide-react";
import { toast } from "sonner";
import { CONTRACTS } from "@/config/contracts";
import { FEE_MANAGER_ABI } from "@/config/launchpadAbis";
import { useDexContext } from "@/context/DexContext";
import { useContractWrite } from "@/hooks/useContractWrite";
import { useFeeManagerState } from "@/hooks/useLaunchpad";
import {
  fmtEth,
  parseEthInput,
  parseWholeNumber,
  sameAddress,
  shortAddress,
} from "@/lib/launchpad/format";
import OwnershipControls from "./OwnershipControls";
import {
  Badge,
  Field,
  Notice,
  Panel,
  Stat,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "./ui";

const bpsToPercent = (bps: unknown): string => {
  if (bps === null || bps === undefined) return "—";
  return `${(Number(bps) / 100).toFixed(2)}%`;
};

interface ShareInputs {
  treasury: string;
  team: string;
  marketing: string;
}

const EMPTY_SHARES: ShareInputs = { treasury: "", team: "", marketing: "" };

export default function FeeManagerPanel() {
  const { wallet } = useDexContext();
  const account = wallet.address;
  const { data: state, mutate } = useFeeManagerState(account);
  const isOwner = sameAddress(state?.owner, account);
  const isCollector = state?.isCollector === true;
  const { pending, run } = useContractWrite(
    CONTRACTS.FEE_MANAGER,
    FEE_MANAGER_ABI,
    () => void mutate(),
  );

  const [shareInputs, setShareInputs] = useState<ShareInputs>(EMPTY_SHARES);
  const [walletInputs, setWalletInputs] = useState<ShareInputs>(EMPTY_SHARES);
  const [collectorInput, setCollectorInput] = useState({ address: "", enabled: true });
  const [withdrawInput, setWithdrawInput] = useState({ to: "", amount: "" });

  const submitShares = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const treasury = parseWholeNumber(shareInputs.treasury);
    const team = parseWholeNumber(shareInputs.team);
    const marketing = parseWholeNumber(shareInputs.marketing);
    if (treasury === null || team === null || marketing === null) {
      toast.error("Shares must be whole basis-point values");
      return;
    }
    void run("shares", "Update fee shares", (fm) => fm.setShares(treasury, team, marketing)).then(
      (ok) => {
        if (ok) setShareInputs(EMPTY_SHARES);
      },
    );
  };

  const submitWallets = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const { treasury, team, marketing } = walletInputs;
    if (![treasury, team, marketing].every((address) => ethers.utils.isAddress(address))) {
      toast.error("Enter valid treasury, team, and marketing addresses");
      return;
    }
    void run("wallets", "Update fee wallets", (fm) =>
      fm.setWallets(treasury, team, marketing),
    ).then((ok) => {
      if (ok) setWalletInputs(EMPTY_SHARES);
    });
  };

  const submitCollector = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const { address, enabled } = collectorInput;
    if (!ethers.utils.isAddress(address)) {
      toast.error("Enter a valid collector address");
      return;
    }
    void run("collector", "Update collector", (fm) => fm.setCollector(address, enabled)).then(
      (ok) => {
        if (ok) setCollectorInput((prev) => ({ ...prev, address: "" }));
      },
    );
  };

  const submitWithdraw = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const amount = parseEthInput(withdrawInput.amount);
    if (!ethers.utils.isAddress(withdrawInput.to) || !amount) {
      toast.error("Enter a valid recipient and amount");
      return;
    }
    void run("withdraw", "Emergency withdraw", (fm) =>
      fm.emergencyWithdraw(withdrawInput.to, amount),
    ).then((ok) => {
      if (ok) setWithdrawInput({ to: "", amount: "" });
    });
  };

  return (
    <div className="space-y-6">
      <Panel
        title="Fee manager"
        description="Collected fees and how they are split"
        icon={<Wallet className="h-5 w-5 text-wolf-pink" />}
        actions={
          <button
            type="button"
            disabled={pending !== null || !account}
            onClick={() => void run("distribute", "Distribute fees", (fm) => fm.distributeFees())}
            className={primaryButtonClass}
          >
            {pending === "distribute" ? "Distributing…" : "Distribute fees"}
          </button>
        }
      >
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Stat label="Balance" value={fmtEth(state?.balance ?? null)} />
          <Stat
            label="Treasury"
            value={shortAddress(state?.treasury)}
            hint={bpsToPercent(state?.treasuryBps)}
          />
          <Stat
            label="Team"
            value={shortAddress(state?.team)}
            hint={bpsToPercent(state?.teamBps)}
          />
          <Stat
            label="Marketing"
            value={shortAddress(state?.marketing)}
            hint={bpsToPercent(state?.marketingBps)}
          />
        </dl>
        <p className="text-xs text-muted-foreground mt-4">
          Your wallet is{" "}
          {!account
            ? "not connected"
            : isCollector
              ? "an authorized collector"
              : "not an authorized collector"}
          . Owner: {shortAddress(state?.owner)}.
        </p>
      </Panel>

      <Panel title="Fee configuration" description="Owner-only split and destination settings">
        {!isOwner ? (
          <Notice>
            Connect the fee manager owner wallet to change shares, destinations, or collectors.
          </Notice>
        ) : (
          <div className="space-y-6">
            <form onSubmit={submitShares} className="grid sm:grid-cols-3 gap-3">
              <Field id="share-treasury" label="Treasury (bps)" hint="Basis points, 10000 = 100%">
                <input
                  id="share-treasury"
                  inputMode="numeric"
                  value={shareInputs.treasury}
                  onChange={(event) =>
                    setShareInputs((prev) => ({ ...prev, treasury: event.target.value }))
                  }
                  className={inputClass}
                />
              </Field>
              <Field id="share-team" label="Team (bps)">
                <input
                  id="share-team"
                  inputMode="numeric"
                  value={shareInputs.team}
                  onChange={(event) =>
                    setShareInputs((prev) => ({ ...prev, team: event.target.value }))
                  }
                  className={inputClass}
                />
              </Field>
              <Field id="share-marketing" label="Marketing (bps)">
                <input
                  id="share-marketing"
                  inputMode="numeric"
                  value={shareInputs.marketing}
                  onChange={(event) =>
                    setShareInputs((prev) => ({ ...prev, marketing: event.target.value }))
                  }
                  className={inputClass}
                />
              </Field>
              <div className="sm:col-span-3">
                <button type="submit" disabled={pending !== null} className={secondaryButtonClass}>
                  {pending === "shares" ? "Saving…" : "Update shares"}
                </button>
              </div>
            </form>

            <form onSubmit={submitWallets} className="space-y-3">
              <Field id="wallet-treasury" label="Treasury wallet">
                <input
                  id="wallet-treasury"
                  value={walletInputs.treasury}
                  onChange={(event) =>
                    setWalletInputs((prev) => ({ ...prev, treasury: event.target.value.trim() }))
                  }
                  placeholder="0x…"
                  autoComplete="off"
                  spellCheck={false}
                  className={inputClass}
                />
              </Field>
              <Field id="wallet-team" label="Team wallet">
                <input
                  id="wallet-team"
                  value={walletInputs.team}
                  onChange={(event) =>
                    setWalletInputs((prev) => ({ ...prev, team: event.target.value.trim() }))
                  }
                  placeholder="0x…"
                  autoComplete="off"
                  spellCheck={false}
                  className={inputClass}
                />
              </Field>
              <Field id="wallet-marketing" label="Marketing wallet">
                <input
                  id="wallet-marketing"
                  value={walletInputs.marketing}
                  onChange={(event) =>
                    setWalletInputs((prev) => ({ ...prev, marketing: event.target.value.trim() }))
                  }
                  placeholder="0x…"
                  autoComplete="off"
                  spellCheck={false}
                  className={inputClass}
                />
              </Field>
              <button type="submit" disabled={pending !== null} className={secondaryButtonClass}>
                {pending === "wallets" ? "Saving…" : "Update wallets"}
              </button>
            </form>

            <form
              onSubmit={submitCollector}
              className="grid sm:grid-cols-[1fr_auto] gap-3 items-end"
            >
              <Field id="collector-address" label="Collector address">
                <input
                  id="collector-address"
                  value={collectorInput.address}
                  onChange={(event) =>
                    setCollectorInput((prev) => ({ ...prev, address: event.target.value.trim() }))
                  }
                  placeholder="0x…"
                  autoComplete="off"
                  spellCheck={false}
                  className={inputClass}
                />
              </Field>
              <div className="flex gap-2">
                <select
                  aria-label="Collector status"
                  value={collectorInput.enabled ? "enable" : "disable"}
                  onChange={(event) =>
                    setCollectorInput((prev) => ({
                      ...prev,
                      enabled: event.target.value === "enable",
                    }))
                  }
                  className={`${inputClass} mt-1 font-sans`}
                >
                  <option value="enable">Authorize</option>
                  <option value="disable">Revoke</option>
                </select>
                <button type="submit" disabled={pending !== null} className={secondaryButtonClass}>
                  {pending === "collector" ? "Saving…" : "Apply"}
                </button>
              </div>
            </form>

            <form onSubmit={submitWithdraw} className="space-y-3">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                Emergency withdraw <Badge tone="warn">Owner only</Badge>
              </h3>
              <Field id="withdraw-to" label="Recipient">
                <input
                  id="withdraw-to"
                  value={withdrawInput.to}
                  onChange={(event) =>
                    setWithdrawInput((prev) => ({ ...prev, to: event.target.value.trim() }))
                  }
                  placeholder="0x…"
                  autoComplete="off"
                  spellCheck={false}
                  className={inputClass}
                />
              </Field>
              <Field id="withdraw-amount" label="Amount (ETH)">
                <input
                  id="withdraw-amount"
                  inputMode="decimal"
                  value={withdrawInput.amount}
                  onChange={(event) =>
                    setWithdrawInput((prev) => ({ ...prev, amount: event.target.value }))
                  }
                  placeholder="0.0"
                  className={inputClass}
                />
              </Field>
              <button type="submit" disabled={pending !== null} className={secondaryButtonClass}>
                {pending === "withdraw" ? "Withdrawing…" : "Withdraw"}
              </button>
            </form>

            <OwnershipControls
              idPrefix="fee-owner"
              contractLabel="the fee manager"
              address={CONTRACTS.FEE_MANAGER}
              abi={FEE_MANAGER_ABI}
              owner={state?.owner}
              onChanged={() => void mutate()}
            />
          </div>
        )}
      </Panel>
    </div>
  );
}
