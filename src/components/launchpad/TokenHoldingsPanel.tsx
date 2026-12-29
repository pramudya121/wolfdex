import { useState, type FormEvent } from "react";
import { ethers } from "ethers";
import { Coins } from "lucide-react";
import { toast } from "sonner";
import { LAUNCH_TOKEN_ABI } from "@/config/launchpadAbis";
import { useDexContext } from "@/context/DexContext";
import { useContractWrite } from "@/hooks/useContractWrite";
import { useTokenBalance } from "@/hooks/useLaunchpad";
import type { CurveDetail } from "@/lib/launchpad/chain";
import { fmtTokens, parseAmount, sameAddress } from "@/lib/launchpad/format";
import OwnershipControls from "./OwnershipControls";
import { Field, Panel, Stat, inputClass, primaryButtonClass, secondaryButtonClass } from "./ui";

interface TokenHoldingsPanelProps {
  detail: CurveDetail;
  onChanged: () => void;
}

export default function TokenHoldingsPanel({ detail, onChanged }: TokenHoldingsPanelProps) {
  const { wallet } = useDexContext();
  const account = wallet.address;
  const symbol = detail.symbol ?? "TOKEN";
  const isTokenOwner = sameAddress(detail.tokenOwner, account);
  const { data: balance, mutate: mutateBalance } = useTokenBalance(detail.token, account);
  const refresh = () => {
    void mutateBalance();
    onChanged();
  };
  const { pending, run } = useContractWrite(detail.token, LAUNCH_TOKEN_ABI, refresh);

  const [transfer, setTransfer] = useState({ to: "", amount: "" });
  const [burnAmount, setBurnAmount] = useState("");
  const [mint, setMint] = useState({ to: "", amount: "" });
  const [bondingCurve, setBondingCurve] = useState("");

  const submitTransfer = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = parseAmount(transfer.amount, detail.decimals);
    if (!ethers.utils.isAddress(transfer.to) || !value) {
      toast.error("Enter a valid recipient and amount");
      return;
    }
    void run("transfer", "Transfer tokens", (token) => token.transfer(transfer.to, value)).then(
      (ok) => {
        if (ok) setTransfer({ to: "", amount: "" });
      },
    );
  };

  const submitBurn = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = parseAmount(burnAmount, detail.decimals);
    if (!value) {
      toast.error("Enter a valid amount to burn");
      return;
    }
    void run("burn", "Burn tokens", (token) => token.burn(value)).then((ok) => {
      if (ok) setBurnAmount("");
    });
  };

  const submitMint = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = parseAmount(mint.amount, detail.decimals);
    if (!ethers.utils.isAddress(mint.to) || !value) {
      toast.error("Enter a valid recipient and amount");
      return;
    }
    void run("mint", "Mint tokens", (token) => token.mint(mint.to, value)).then((ok) => {
      if (ok) setMint({ to: "", amount: "" });
    });
  };

  const submitBondingCurve = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ethers.utils.isAddress(bondingCurve)) {
      toast.error("Enter a valid bonding curve address");
      return;
    }
    void run("set-curve", "Set bonding curve", (token) => token.setBondingCurve(bondingCurve)).then(
      (ok) => {
        if (ok) setBondingCurve("");
      },
    );
  };

  return (
    <Panel
      title="Token holdings"
      description="Your balance and token-level actions"
      icon={<Coins className="h-5 w-5 text-wolf-pink" />}
    >
      <dl className="grid grid-cols-2 gap-3 mb-6">
        <Stat
          label="Your balance"
          value={
            account
              ? `${fmtTokens(balance ?? null, detail.decimals, 4)} ${symbol}`
              : "Connect wallet"
          }
        />
        <Stat
          label="Total supply"
          value={`${fmtTokens(detail.totalSupply, detail.decimals, 0)} ${symbol}`}
        />
      </dl>

      <div className="grid md:grid-cols-2 gap-6">
        <form onSubmit={submitTransfer} className="space-y-3">
          <h3 className="text-sm font-semibold">Transfer</h3>
          <Field id="transfer-to" label="Recipient">
            <input
              id="transfer-to"
              value={transfer.to}
              onChange={(event) =>
                setTransfer((prev) => ({ ...prev, to: event.target.value.trim() }))
              }
              placeholder="0x…"
              autoComplete="off"
              spellCheck={false}
              className={inputClass}
            />
          </Field>
          <Field id="transfer-amount" label={`Amount (${symbol})`}>
            <input
              id="transfer-amount"
              inputMode="decimal"
              value={transfer.amount}
              onChange={(event) =>
                setTransfer((prev) => ({
                  ...prev,
                  amount: event.target.value.replace(/,/g, "."),
                }))
              }
              placeholder="0.0"
              className={inputClass}
            />
          </Field>
          <button
            type="submit"
            disabled={!account || pending !== null}
            className={primaryButtonClass}
          >
            {pending === "transfer" ? "Sending…" : "Transfer"}
          </button>
        </form>

        <form onSubmit={submitBurn} className="space-y-3">
          <h3 className="text-sm font-semibold">Burn</h3>
          <Field
            id="burn-amount"
            label={`Amount (${symbol})`}
            hint="Burns tokens from your own balance."
          >
            <input
              id="burn-amount"
              inputMode="decimal"
              value={burnAmount}
              onChange={(event) => setBurnAmount(event.target.value.replace(/,/g, "."))}
              placeholder="0.0"
              className={inputClass}
            />
          </Field>
          <button
            type="submit"
            disabled={!account || pending !== null}
            className={secondaryButtonClass}
          >
            {pending === "burn" ? "Burning…" : "Burn tokens"}
          </button>
        </form>
      </div>

      {isTokenOwner && (
        <div className="space-y-6 mt-8 pt-6 border-t border-wolf-border/30">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold">Token owner</h3>
              <p className="text-xs text-muted-foreground">
                Trading is {detail.tradingEnabled ? "enabled" : "not enabled"} for this token.
              </p>
            </div>
            <button
              type="button"
              disabled={detail.tradingEnabled === true || pending !== null}
              onClick={() =>
                void run("enable", "Enable token trading", (token) => token.enableTrading())
              }
              className={primaryButtonClass}
            >
              {pending === "enable" ? "Enabling…" : "Enable trading"}
            </button>
          </div>

          <form onSubmit={submitMint} className="grid sm:grid-cols-2 gap-3">
            <Field id="mint-to" label="Mint to">
              <input
                id="mint-to"
                value={mint.to}
                onChange={(event) =>
                  setMint((prev) => ({ ...prev, to: event.target.value.trim() }))
                }
                placeholder="0x…"
                autoComplete="off"
                spellCheck={false}
                className={inputClass}
              />
            </Field>
            <Field id="mint-amount" label={`Amount (${symbol})`}>
              <input
                id="mint-amount"
                inputMode="decimal"
                value={mint.amount}
                onChange={(event) =>
                  setMint((prev) => ({
                    ...prev,
                    amount: event.target.value.replace(/,/g, "."),
                  }))
                }
                placeholder="0.0"
                className={inputClass}
              />
            </Field>
            <div className="sm:col-span-2">
              <button type="submit" disabled={pending !== null} className={secondaryButtonClass}>
                {pending === "mint" ? "Minting…" : "Mint tokens"}
              </button>
            </div>
          </form>

          <form onSubmit={submitBondingCurve} className="space-y-3">
            <Field
              id="set-curve"
              label="Bonding curve address"
              hint="Links the token to its curve."
            >
              <input
                id="set-curve"
                value={bondingCurve}
                onChange={(event) => setBondingCurve(event.target.value.trim())}
                placeholder="0x…"
                autoComplete="off"
                spellCheck={false}
                className={inputClass}
              />
            </Field>
            <button type="submit" disabled={pending !== null} className={secondaryButtonClass}>
              {pending === "set-curve" ? "Saving…" : "Set bonding curve"}
            </button>
          </form>

          <OwnershipControls
            idPrefix="token-owner"
            contractLabel={`token ${symbol}`}
            address={detail.token}
            abi={LAUNCH_TOKEN_ABI}
            owner={detail.tokenOwner}
            onChanged={refresh}
          />
        </div>
      )}
    </Panel>
  );
}
