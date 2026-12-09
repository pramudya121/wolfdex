import { useState, type FormEvent } from "react";
import { ethers } from "ethers";
import { Lock } from "lucide-react";
import { toast } from "sonner";
import { CONTRACTS } from "@/config/contracts";
import { LAUNCH_TOKEN_ABI, LP_LOCKER_ABI } from "@/config/launchpadAbis";
import { useDexContext } from "@/context/DexContext";
import { useContractWrite } from "@/hooks/useContractWrite";
import {
  useLpLockerState,
  useTokenAllowance,
  useTokenBalance,
  useTokenMeta,
} from "@/hooks/useLaunchpad";
import type { LockRecord } from "@/lib/launchpad/chain";
import {
  daysToSeconds,
  fmtDate,
  fmtDuration,
  fmtTokens,
  parseAmount,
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

function LockRow({ lock, onChanged }: { lock: LockRecord; onChanged: () => void }) {
  const { data: meta } = useTokenMeta(lock.token);
  const { pending, run } = useContractWrite(CONTRACTS.LP_LOCKER, LP_LOCKER_ABI, onChanged);
  const unlocked = Date.now() / 1000 >= lock.unlockTime;
  const status = lock.withdrawn ? "Withdrawn" : unlocked ? "Unlocked" : "Locked";
  const tone = lock.withdrawn ? "neutral" : unlocked ? "live" : "warn";

  return (
    <li className="rounded-xl border border-wolf-border/30 bg-wolf-surface/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
      <div className="min-w-0">
        <p className="text-sm font-semibold">
          Lock #{lock.id} · {meta?.symbol ?? shortAddress(lock.token)}
        </p>
        <p className="text-xs text-muted-foreground font-mono truncate">
          {fmtTokens(lock.amount, meta?.decimals ?? 18, 4)} {meta?.symbol ?? ""} · unlocks{" "}
          {fmtDate(lock.unlockTime)}
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <Badge tone={tone}>{status}</Badge>
        {!lock.withdrawn && unlocked && (
          <button
            type="button"
            disabled={pending !== null}
            onClick={() =>
              void run("withdraw", "Withdraw lock", (locker) => locker.withdraw(lock.id))
            }
            className={secondaryButtonClass}
          >
            {pending === "withdraw" ? "Withdrawing…" : "Withdraw"}
          </button>
        )}
      </div>
    </li>
  );
}

export default function LpLockerPanel() {
  const { wallet } = useDexContext();
  const account = wallet.address;
  const { data: state, mutate } = useLpLockerState(account);
  const isOwner = sameAddress(state?.owner, account);
  const refresh = () => void mutate();
  const { pending, run } = useContractWrite(CONTRACTS.LP_LOCKER, LP_LOCKER_ABI, refresh);

  const [lockForm, setLockForm] = useState({ token: "", amount: "", days: "30" });
  const [extendForm, setExtendForm] = useState({ lockId: "", days: "" });
  const [boundsForm, setBoundsForm] = useState({ minDays: "", maxDays: "" });

  const tokenAddress = ethers.utils.isAddress(lockForm.token) ? lockForm.token : null;
  const { data: meta } = useTokenMeta(tokenAddress);
  const { data: balance } = useTokenBalance(tokenAddress, account);
  const { data: allowance, mutate: mutateAllowance } = useTokenAllowance(
    tokenAddress,
    account,
    CONTRACTS.LP_LOCKER,
  );
  const tokenWrite = useContractWrite(
    tokenAddress ?? "",
    LAUNCH_TOKEN_ABI,
    () => void mutateAllowance(),
  );

  const amount = parseAmount(lockForm.amount, meta?.decimals ?? 18);
  const durationSeconds = daysToSeconds(lockForm.days);
  const durationError =
    durationSeconds === null
      ? "Enter a lock duration in days"
      : state?.minDuration && durationSeconds < state.minDuration
        ? `Minimum lock is ${fmtDuration(state.minDuration)}`
        : state?.maxDuration && durationSeconds > state.maxDuration
          ? `Maximum lock is ${fmtDuration(state.maxDuration)}`
          : null;
  const needsApproval = !!amount && !!allowance && allowance.lt(amount);
  const lockBlockReason = !account
    ? "Connect your wallet to lock tokens."
    : !tokenAddress
      ? "Enter a valid token address."
      : amount && balance && amount.gt(balance)
        ? "Amount exceeds your token balance."
        : durationError;

  const handleApprove = () => {
    if (!tokenAddress || !amount) return;
    void tokenWrite.run("approve", "Approve LP lock", (token) =>
      token.approve(CONTRACTS.LP_LOCKER, amount),
    );
  };

  const submitLock = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!tokenAddress || !amount || durationSeconds === null || durationError) {
      toast.error(durationError ?? "Enter a valid token, amount, and duration");
      return;
    }
    void run("lock", "Lock tokens", (locker) =>
      locker.lock(tokenAddress, amount, durationSeconds),
    ).then((ok) => {
      if (ok) setLockForm((prev) => ({ ...prev, amount: "" }));
    });
  };

  const submitExtend = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const lockId = parseWholeNumber(extendForm.lockId);
    const additional = daysToSeconds(extendForm.days);
    if (lockId === null || additional === null) {
      toast.error("Enter a lock ID and additional days");
      return;
    }
    void run("extend", "Extend lock", (locker) => locker.extendLock(lockId, additional)).then(
      (ok) => {
        if (ok) setExtendForm({ lockId: "", days: "" });
      },
    );
  };

  const submitBounds = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minSeconds = daysToSeconds(boundsForm.minDays);
    const maxSeconds = daysToSeconds(boundsForm.maxDays);
    if (!minSeconds || !maxSeconds || minSeconds > maxSeconds) {
      toast.error("Enter a minimum and maximum in days, with minimum not above maximum");
      return;
    }
    void run("bounds", "Update lock bounds", (locker) =>
      locker.setMinMaxDuration(minSeconds, maxSeconds),
    ).then((ok) => {
      if (ok) setBoundsForm({ minDays: "", maxDays: "" });
    });
  };

  const locks = state?.locks ?? [];

  return (
    <div className="space-y-6">
      <Panel
        title="LP locker"
        description="Lock LP or ERC20 tokens for a fixed duration, then withdraw after unlock"
        icon={<Lock className="h-5 w-5 text-wolf-pink" />}
      >
        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-6">
          <Stat label="Minimum lock" value={fmtDuration(state?.minDuration)} />
          <Stat label="Maximum lock" value={fmtDuration(state?.maxDuration)} />
          <Stat label="Your locks" value={account ? String(locks.length) : "Connect wallet"} />
        </dl>

        <form onSubmit={submitLock} className="space-y-4">
          <Field id="lock-token" label="Token address">
            <input
              id="lock-token"
              value={lockForm.token}
              onChange={(event) =>
                setLockForm((prev) => ({ ...prev, token: event.target.value.trim() }))
              }
              placeholder="0x…"
              autoComplete="off"
              spellCheck={false}
              className={inputClass}
            />
          </Field>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field
              id="lock-amount"
              label={`Amount ${meta?.symbol ? `(${meta.symbol})` : ""}`}
              hint={
                tokenAddress && balance
                  ? `Balance ${fmtTokens(balance, meta?.decimals ?? 18, 4)}`
                  : undefined
              }
            >
              <input
                id="lock-amount"
                inputMode="decimal"
                value={lockForm.amount}
                onChange={(event) =>
                  setLockForm((prev) => ({ ...prev, amount: event.target.value }))
                }
                placeholder="0.0"
                className={inputClass}
              />
            </Field>
            <Field id="lock-days" label="Duration (days)">
              <input
                id="lock-days"
                inputMode="decimal"
                value={lockForm.days}
                onChange={(event) => setLockForm((prev) => ({ ...prev, days: event.target.value }))}
                className={inputClass}
              />
            </Field>
          </div>

          {lockBlockReason && lockForm.token && <Notice tone="warn">{lockBlockReason}</Notice>}

          {needsApproval ? (
            <button
              type="button"
              onClick={handleApprove}
              disabled={!!lockBlockReason || tokenWrite.pending !== null}
              className={primaryButtonClass}
            >
              {tokenWrite.pending === "approve" ? "Approving…" : "Approve tokens for locking"}
            </button>
          ) : (
            <button
              type="submit"
              disabled={!!lockBlockReason || !amount || pending !== null}
              className={primaryButtonClass}
            >
              {pending === "lock" ? "Locking…" : "Lock tokens"}
            </button>
          )}
        </form>
      </Panel>

      <Panel title="Your locks" description="Withdraw when unlocked, or extend an existing lock">
        {!account && <Notice>Connect your wallet to see your locks.</Notice>}
        {account && locks.length === 0 && <Notice>You have no locks yet.</Notice>}
        {locks.length > 0 && (
          <ul className="space-y-3 mb-6">
            {locks.map((lock) => (
              <LockRow key={lock.id} lock={lock} onChanged={refresh} />
            ))}
          </ul>
        )}

        <form onSubmit={submitExtend} className="grid sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
          <Field id="extend-id" label="Lock ID">
            <input
              id="extend-id"
              inputMode="numeric"
              value={extendForm.lockId}
              onChange={(event) =>
                setExtendForm((prev) => ({ ...prev, lockId: event.target.value }))
              }
              className={inputClass}
            />
          </Field>
          <Field id="extend-days" label="Add days">
            <input
              id="extend-days"
              inputMode="decimal"
              value={extendForm.days}
              onChange={(event) => setExtendForm((prev) => ({ ...prev, days: event.target.value }))}
              className={inputClass}
            />
          </Field>
          <button
            type="submit"
            disabled={!account || pending !== null}
            className={secondaryButtonClass}
          >
            {pending === "extend" ? "Extending…" : "Extend lock"}
          </button>
        </form>
      </Panel>

      <Panel title="Locker settings" description="Owner-only duration bounds">
        {!isOwner ? (
          <Notice>Connect the LP locker owner wallet to change duration bounds.</Notice>
        ) : (
          <div className="space-y-6">
            <form
              onSubmit={submitBounds}
              className="grid sm:grid-cols-[1fr_1fr_auto] gap-3 items-end"
            >
              <Field id="bounds-min" label="Minimum (days)">
                <input
                  id="bounds-min"
                  inputMode="decimal"
                  value={boundsForm.minDays}
                  onChange={(event) =>
                    setBoundsForm((prev) => ({ ...prev, minDays: event.target.value }))
                  }
                  className={inputClass}
                />
              </Field>
              <Field id="bounds-max" label="Maximum (days)">
                <input
                  id="bounds-max"
                  inputMode="decimal"
                  value={boundsForm.maxDays}
                  onChange={(event) =>
                    setBoundsForm((prev) => ({ ...prev, maxDays: event.target.value }))
                  }
                  className={inputClass}
                />
              </Field>
              <button type="submit" disabled={pending !== null} className={secondaryButtonClass}>
                {pending === "bounds" ? "Saving…" : "Update bounds"}
              </button>
            </form>

            <OwnershipControls
              idPrefix="locker-owner"
              contractLabel="the LP locker"
              address={CONTRACTS.LP_LOCKER}
              abi={LP_LOCKER_ABI}
              owner={state?.owner}
              onChanged={refresh}
            />
          </div>
        )}
      </Panel>
    </div>
  );
}
