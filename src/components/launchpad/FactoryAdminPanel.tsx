import { useState, type FormEvent } from "react";
import useSWR from "swr";
import { ethers } from "ethers";
import { Building2 } from "lucide-react";
import { toast } from "sonner";
import { CONTRACTS } from "@/config/contracts";
import { LAUNCHPAD_FACTORY_ABI } from "@/config/launchpadAbis";
import { useDexContext } from "@/context/DexContext";
import { useContractWrite } from "@/hooks/useContractWrite";
import { useFactoryInfo } from "@/hooks/useLaunchpad";
import { factoryAt, isZeroAddress } from "@/lib/launchpad/chain";
import {
  explorerAddressUrl,
  fmtEth,
  parseEthInput,
  sameAddress,
  shortAddress,
} from "@/lib/launchpad/format";
import OwnershipControls from "./OwnershipControls";
import { Field, Notice, Panel, Stat, inputClass, secondaryButtonClass } from "./ui";

async function fetchTokenLookup([, token]: [string, string]) {
  const info = await factoryAt().getTokenInfo(token);
  return { curve: info.curve as string, creator: info.creator as string };
}

export default function FactoryAdminPanel() {
  const { wallet } = useDexContext();
  const account = wallet.address;
  const { data: info, mutate } = useFactoryInfo();
  const isOwner = sameAddress(info?.owner, account);
  const { pending, run } = useContractWrite(
    CONTRACTS.LAUNCHPAD_FACTORY,
    LAUNCHPAD_FACTORY_ABI,
    () => void mutate(),
  );

  const [forms, setForms] = useState({ fee: "", recipient: "", router: "" });
  const [lookup, setLookup] = useState("");
  const lookupValid = ethers.utils.isAddress(lookup);
  const {
    data: tokenLookup,
    error: lookupError,
    isLoading: lookupLoading,
  } = useSWR(lookupValid ? ["launchpad:factory-lookup", lookup] : null, fetchTokenLookup);

  const submitFee = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fee = parseEthInput(forms.fee);
    if (!fee) {
      toast.error("Enter a creation fee in ETH (0 or more)");
      return;
    }
    void run("fee", "Update creation fee", (factory) => factory.setCreationFee(fee)).then((ok) => {
      if (ok) setForms((prev) => ({ ...prev, fee: "" }));
    });
  };

  const submitRecipient = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ethers.utils.isAddress(forms.recipient)) {
      toast.error("Enter a valid fee recipient address");
      return;
    }
    void run("recipient", "Update fee recipient", (factory) =>
      factory.setFeeRecipient(forms.recipient),
    ).then((ok) => {
      if (ok) setForms((prev) => ({ ...prev, recipient: "" }));
    });
  };

  const submitRouter = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ethers.utils.isAddress(forms.router)) {
      toast.error("Enter a valid router address");
      return;
    }
    void run("router", "Update router", (factory) => factory.setRouter(forms.router)).then((ok) => {
      if (ok) setForms((prev) => ({ ...prev, router: "" }));
    });
  };

  return (
    <div className="space-y-6">
      <Panel
        title="Factory"
        description="Creation fee, fee recipient, router, and token lookup"
        icon={<Building2 className="h-5 w-5 text-wolf-pink" />}
      >
        <dl className="grid grid-cols-2 gap-3 mb-6">
          <Stat label="Creation fee" value={fmtEth(info?.creationFee ?? null)} />
          <Stat label="Launches" value={String(info?.allTokensLength ?? "—")} />
          <Stat label="Fee recipient" value={shortAddress(info?.feeRecipient)} />
          <Stat label="Router" value={shortAddress(info?.router)} />
          <Stat label="Owner" value={shortAddress(info?.owner)} />
        </dl>

        <div className="space-y-3">
          <Field
            id="factory-lookup"
            label="Look up a token"
            hint="Returns its bonding curve and creator from the factory."
          >
            <input
              id="factory-lookup"
              value={lookup}
              onChange={(event) => setLookup(event.target.value.trim())}
              placeholder="0x…"
              autoComplete="off"
              spellCheck={false}
              className={inputClass}
            />
          </Field>
          {lookup && !lookupValid && (
            <Notice tone="warn">Enter a full token address to look it up.</Notice>
          )}
          {lookupLoading && <Notice>Looking up token…</Notice>}
          {lookupError && (
            <Notice tone="error">The factory lookup failed. Try again shortly.</Notice>
          )}
          {tokenLookup && isZeroAddress(tokenLookup.curve) && (
            <Notice tone="warn">This token is not registered with the factory.</Notice>
          )}
          {tokenLookup && !isZeroAddress(tokenLookup.curve) && (
            <dl className="grid sm:grid-cols-2 gap-3">
              <Stat
                label="Bonding curve"
                value={
                  <a
                    href={explorerAddressUrl(tokenLookup.curve)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-wolf-pink hover:underline"
                  >
                    {shortAddress(tokenLookup.curve)}
                  </a>
                }
              />
              <Stat label="Creator" value={shortAddress(tokenLookup.creator)} />
            </dl>
          )}
        </div>
      </Panel>

      <Panel title="Factory settings" description="Owner-only configuration for new launches">
        {!isOwner && (
          <Notice>
            Connect the factory owner wallet to change these settings. Current owner:{" "}
            {shortAddress(info?.owner)}.
          </Notice>
        )}
        {isOwner && (
          <div className="space-y-6">
            <form onSubmit={submitFee} className="space-y-3">
              <Field
                id="factory-fee"
                label="Creation fee (ETH)"
                hint="Set to 0 to make launches free."
              >
                <input
                  id="factory-fee"
                  inputMode="decimal"
                  value={forms.fee}
                  onChange={(event) => setForms((prev) => ({ ...prev, fee: event.target.value }))}
                  placeholder="0.0"
                  className={inputClass}
                />
              </Field>
              <button type="submit" disabled={pending !== null} className={secondaryButtonClass}>
                {pending === "fee" ? "Saving…" : "Update creation fee"}
              </button>
            </form>

            <form onSubmit={submitRecipient} className="space-y-3">
              <Field id="factory-recipient" label="Fee recipient">
                <input
                  id="factory-recipient"
                  value={forms.recipient}
                  onChange={(event) =>
                    setForms((prev) => ({ ...prev, recipient: event.target.value.trim() }))
                  }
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

            <form onSubmit={submitRouter} className="space-y-3">
              <Field id="factory-router" label="Router">
                <input
                  id="factory-router"
                  value={forms.router}
                  onChange={(event) =>
                    setForms((prev) => ({ ...prev, router: event.target.value.trim() }))
                  }
                  placeholder="0x…"
                  autoComplete="off"
                  spellCheck={false}
                  className={inputClass}
                />
              </Field>
              <button type="submit" disabled={pending !== null} className={secondaryButtonClass}>
                {pending === "router" ? "Saving…" : "Update router"}
              </button>
            </form>

            <OwnershipControls
              idPrefix="factory-owner"
              contractLabel="the launchpad factory"
              address={CONTRACTS.LAUNCHPAD_FACTORY}
              abi={LAUNCHPAD_FACTORY_ABI}
              owner={info?.owner}
              onChanged={() => void mutate()}
            />
          </div>
        )}
      </Panel>
    </div>
  );
}
