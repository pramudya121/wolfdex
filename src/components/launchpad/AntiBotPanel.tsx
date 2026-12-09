import { useState, type FormEvent } from "react";
import { ethers } from "ethers";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { CONTRACTS } from "@/config/contracts";
import { ANTI_BOT_MANAGER_ABI } from "@/config/launchpadAbis";
import { useDexContext } from "@/context/DexContext";
import { useContractWrite } from "@/hooks/useContractWrite";
import { useAntiBotCheck, useAntiBotState } from "@/hooks/useLaunchpad";
import {
  fmtDate,
  fmtDuration,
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

const LIST_ACTIONS = [
  { value: "whitelist-add", label: "Add to whitelist", list: "whitelist", status: true },
  { value: "whitelist-remove", label: "Remove from whitelist", list: "whitelist", status: false },
  { value: "blacklist-add", label: "Add to blacklist", list: "blacklist", status: true },
  { value: "blacklist-remove", label: "Remove from blacklist", list: "blacklist", status: false },
] as const;

type ListActionValue = (typeof LIST_ACTIONS)[number]["value"];

export default function AntiBotPanel() {
  const { wallet } = useDexContext();
  const account = wallet.address;
  const { data: state, mutate } = useAntiBotState(account);
  const isOwner = sameAddress(state?.owner, account);
  const { pending, run } = useContractWrite(
    CONTRACTS.ANTI_BOT_MANAGER,
    ANTI_BOT_MANAGER_ABI,
    () => void mutate(),
  );

  const [check, setCheck] = useState({ address: "", amount: "" });
  const [listForm, setListForm] = useState<{ addresses: string; action: ListActionValue }>({
    addresses: "",
    action: "whitelist-add",
  });
  const [cooldownInput, setCooldownInput] = useState("");
  const [maxTxInput, setMaxTxInput] = useState("");
  const [lastTxAddress, setLastTxAddress] = useState("");

  const checkTarget = check.address.trim() || account || "";
  const checkTargetValid = ethers.utils.isAddress(checkTarget) ? checkTarget : null;
  const checkAmount = parseEthInput(check.amount);
  const { data: eligible } = useAntiBotCheck(checkTargetValid, checkAmount);
  const whitelistOn = state?.whitelistEnabled === true;

  const toggleWhitelist = () => {
    void run("whitelist-toggle", whitelistOn ? "Disable whitelist" : "Enable whitelist", (bot) =>
      bot.setWhitelistEnabled(!whitelistOn),
    );
  };

  const submitList = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const action = LIST_ACTIONS.find((option) => option.value === listForm.action);
    const addresses = listForm.addresses
      .split(/[\s,]+/)
      .map((value) => value.trim())
      .filter(Boolean);
    if (
      !action ||
      addresses.length === 0 ||
      !addresses.every((address) => ethers.utils.isAddress(address))
    ) {
      toast.error("Enter one or more valid addresses");
      return;
    }
    const isBatch = addresses.length > 1;
    void run("list", action.label, (bot) => {
      if (action.list === "whitelist") {
        return isBatch
          ? bot.setWhitelistBatch(addresses, action.status)
          : bot.setWhitelist(addresses[0], action.status);
      }
      return isBatch
        ? bot.setBlacklistBatch(addresses, action.status)
        : bot.setBlacklist(addresses[0], action.status);
    }).then((ok) => {
      if (ok) setListForm((prev) => ({ ...prev, addresses: "" }));
    });
  };

  const submitCooldown = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const seconds = parseWholeNumber(cooldownInput);
    if (seconds === null) {
      toast.error("Enter the cooldown in whole seconds");
      return;
    }
    if (
      state?.minCooldown !== null &&
      state?.minCooldown !== undefined &&
      seconds < state.minCooldown
    ) {
      toast.error(`Cooldown must be at least ${fmtDuration(state.minCooldown)}`);
      return;
    }
    if (
      state?.maxCooldown !== null &&
      state?.maxCooldown !== undefined &&
      seconds > state.maxCooldown
    ) {
      toast.error(`Cooldown cannot exceed ${fmtDuration(state.maxCooldown)}`);
      return;
    }
    void run("cooldown", "Update cooldown", (bot) => bot.setCooldown(seconds)).then((ok) => {
      if (ok) setCooldownInput("");
    });
  };

  const submitMaxTx = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const amount = parseEthInput(maxTxInput);
    if (!amount) {
      toast.error("Enter a maximum transaction amount in ETH");
      return;
    }
    if (state?.maxTxLimit && amount.gt(state.maxTxLimit)) {
      toast.error(`Maximum transaction limit is ${fmtEth(state.maxTxLimit)}`);
      return;
    }
    void run("max-tx", "Update max transaction", (bot) => bot.setMaxTxAmount(amount)).then((ok) => {
      if (ok) setMaxTxInput("");
    });
  };

  const submitLastTx = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ethers.utils.isAddress(lastTxAddress)) {
      toast.error("Enter a valid address");
      return;
    }
    void run("last-tx", "Update last transaction", (bot) => bot.updateLastTx(lastTxAddress)).then(
      (ok) => {
        if (ok) setLastTxAddress("");
      },
    );
  };

  const eligibilityLabel = eligible === true ? "Eligible" : eligible === false ? "Blocked" : "—";
  const eligibilityTone = eligible === true ? "live" : eligible === false ? "warn" : "neutral";

  return (
    <div className="space-y-6">
      <Panel
        title="Anti-bot protection"
        description="Cooldowns, transaction limits, and whitelist/blacklist status"
        icon={<ShieldCheck className="h-5 w-5 text-wolf-pink" />}
      >
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          <Stat
            label="Whitelist"
            value={state?.whitelistEnabled === null ? "—" : whitelistOn ? "Enabled" : "Disabled"}
          />
          <Stat label="Cooldown" value={fmtDuration(state?.cooldownTime)} />
          <Stat label="Max tx amount" value={fmtEth(state?.maxTxAmount ?? null)} />
          <Stat label="Owner" value={shortAddress(state?.owner)} />
        </dl>

        {account && state?.userStatus && (
          <div className="rounded-xl border border-wolf-border/30 bg-wolf-surface/50 p-4 mb-6 flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold mr-2">Your wallet</span>
            <Badge tone={state.userStatus.canTrade ? "live" : "warn"}>
              {state.userStatus.canTrade ? "Can trade" : "Cannot trade"}
            </Badge>
            {state.userStatus.whitelisted && <Badge tone="live">Whitelisted</Badge>}
            {state.userStatus.blacklisted && <Badge tone="warn">Blacklisted</Badge>}
            <span className="text-xs text-muted-foreground ml-auto">
              Last transaction {fmtDate(state.userStatus.lastTransaction)}
            </span>
          </div>
        )}

        <div className="space-y-3">
          <h3 className="text-sm font-semibold">Check a wallet</h3>
          <div className="grid sm:grid-cols-[1fr_1fr] gap-3">
            <Field id="check-address" label="Wallet" hint="Defaults to your connected wallet.">
              <input
                id="check-address"
                value={check.address}
                onChange={(event) =>
                  setCheck((prev) => ({ ...prev, address: event.target.value.trim() }))
                }
                placeholder={account ?? "0x…"}
                autoComplete="off"
                spellCheck={false}
                className={inputClass}
              />
            </Field>
            <Field id="check-amount" label="Purchase amount (ETH)">
              <input
                id="check-amount"
                inputMode="decimal"
                value={check.amount}
                onChange={(event) => setCheck((prev) => ({ ...prev, amount: event.target.value }))}
                placeholder="0.0"
                className={inputClass}
              />
            </Field>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground">Result</span>
            <Badge tone={eligibilityTone}>{eligibilityLabel}</Badge>
          </div>
        </div>
      </Panel>

      <Panel title="Anti-bot settings" description="Owner-only list and limit management">
        {!isOwner ? (
          <Notice>Connect the anti-bot owner wallet to manage lists, cooldowns, and limits.</Notice>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                Whitelist enforcement is {whitelistOn ? "on" : "off"}.
              </p>
              <button
                type="button"
                onClick={toggleWhitelist}
                disabled={pending !== null || state?.whitelistEnabled === null}
                className={secondaryButtonClass}
              >
                {whitelistOn ? "Disable whitelist" : "Enable whitelist"}
              </button>
            </div>

            <form onSubmit={submitList} className="space-y-3">
              <Field
                id="list-addresses"
                label="Addresses"
                hint="Separate multiple addresses with commas or spaces. Multiple addresses use the batch function."
              >
                <textarea
                  id="list-addresses"
                  rows={3}
                  value={listForm.addresses}
                  onChange={(event) =>
                    setListForm((prev) => ({ ...prev, addresses: event.target.value }))
                  }
                  placeholder="0x…, 0x…"
                  spellCheck={false}
                  className={`${inputClass} font-mono text-sm`}
                />
              </Field>
              <div className="grid sm:grid-cols-[1fr_auto] gap-3 items-end">
                <Field id="list-action" label="Action">
                  <select
                    id="list-action"
                    value={listForm.action}
                    onChange={(event) =>
                      setListForm((prev) => ({
                        ...prev,
                        action: event.target.value as ListActionValue,
                      }))
                    }
                    className={`${inputClass} font-sans`}
                  >
                    {LIST_ACTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <button type="submit" disabled={pending !== null} className={secondaryButtonClass}>
                  {pending === "list" ? "Saving…" : "Apply"}
                </button>
              </div>
            </form>

            <form
              onSubmit={submitCooldown}
              className="grid sm:grid-cols-[1fr_auto] gap-3 items-end"
            >
              <Field
                id="cooldown-seconds"
                label="Cooldown (seconds)"
                hint={`Allowed ${fmtDuration(state?.minCooldown)} to ${fmtDuration(state?.maxCooldown)}`}
              >
                <input
                  id="cooldown-seconds"
                  inputMode="numeric"
                  value={cooldownInput}
                  onChange={(event) => setCooldownInput(event.target.value)}
                  className={inputClass}
                />
              </Field>
              <button type="submit" disabled={pending !== null} className={secondaryButtonClass}>
                {pending === "cooldown" ? "Saving…" : "Set cooldown"}
              </button>
            </form>

            <form onSubmit={submitMaxTx} className="grid sm:grid-cols-[1fr_auto] gap-3 items-end">
              <Field
                id="max-tx"
                label="Max transaction (ETH)"
                hint={`Limit ${fmtEth(state?.maxTxLimit ?? null)}`}
              >
                <input
                  id="max-tx"
                  inputMode="decimal"
                  value={maxTxInput}
                  onChange={(event) => setMaxTxInput(event.target.value)}
                  placeholder="0.0"
                  className={inputClass}
                />
              </Field>
              <button type="submit" disabled={pending !== null} className={secondaryButtonClass}>
                {pending === "max-tx" ? "Saving…" : "Set max"}
              </button>
            </form>

            <form onSubmit={submitLastTx} className="grid sm:grid-cols-[1fr_auto] gap-3 items-end">
              <Field id="last-tx-address" label="Reset last-transaction time for">
                <input
                  id="last-tx-address"
                  value={lastTxAddress}
                  onChange={(event) => setLastTxAddress(event.target.value.trim())}
                  placeholder="0x…"
                  autoComplete="off"
                  spellCheck={false}
                  className={inputClass}
                />
              </Field>
              <button type="submit" disabled={pending !== null} className={secondaryButtonClass}>
                {pending === "last-tx" ? "Saving…" : "Update"}
              </button>
            </form>

            <OwnershipControls
              idPrefix="antibot-owner"
              contractLabel="the anti-bot manager"
              address={CONTRACTS.ANTI_BOT_MANAGER}
              abi={ANTI_BOT_MANAGER_ABI}
              owner={state?.owner}
              onChanged={() => void mutate()}
            />
          </div>
        )}
      </Panel>
    </div>
  );
}
