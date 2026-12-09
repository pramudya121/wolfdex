import { useState, type FormEvent } from "react";
import { ethers } from "ethers";
import { toast } from "sonner";
import { useDexContext } from "@/context/DexContext";
import { useContractWrite } from "@/hooks/useContractWrite";
import { sameAddress } from "@/lib/launchpad/format";
import { Field, Notice, inputClass, primaryButtonClass, secondaryButtonClass } from "./ui";

interface OwnershipControlsProps {
  idPrefix: string;
  contractLabel: string;
  address: string;
  abi: ethers.ContractInterface;
  owner: string | null | undefined;
  onChanged: () => void;
}

export default function OwnershipControls({
  idPrefix,
  contractLabel,
  address,
  abi,
  owner,
  onChanged,
}: OwnershipControlsProps) {
  const { wallet } = useDexContext();
  const [newOwner, setNewOwner] = useState("");
  const { pending, run } = useContractWrite(address, abi, onChanged);

  if (!sameAddress(owner, wallet.address)) return null;

  const handleTransfer = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ethers.utils.isAddress(newOwner)) {
      toast.error("Enter a valid new owner address");
      return;
    }
    void run("transfer-ownership", "Transfer ownership", (contract) =>
      contract.transferOwnership(newOwner),
    ).then((ok) => {
      if (ok) setNewOwner("");
    });
  };

  const handleRenounce = () => {
    if (
      !window.confirm(
        `Renounce ownership of ${contractLabel}? Owner-only controls will become unusable.`,
      )
    )
      return;
    void run("renounce-ownership", "Renounce ownership", (contract) =>
      contract.renounceOwnership(),
    );
  };

  return (
    <div className="space-y-4 pt-2 border-t border-wolf-border/30">
      <h4 className="text-sm font-semibold pt-4">Ownership</h4>
      <form onSubmit={handleTransfer} className="space-y-3">
        <Field id={`${idPrefix}-new-owner`} label="New owner address">
          <input
            id={`${idPrefix}-new-owner`}
            value={newOwner}
            onChange={(event) => setNewOwner(event.target.value.trim())}
            placeholder="0x…"
            autoComplete="off"
            spellCheck={false}
            className={inputClass}
          />
        </Field>
        <button type="submit" disabled={pending !== null} className={secondaryButtonClass}>
          {pending === "transfer-ownership" ? "Transferring…" : "Transfer ownership"}
        </button>
      </form>
      <Notice tone="warn">Renouncing ownership cannot be undone.</Notice>
      <button
        type="button"
        onClick={handleRenounce}
        disabled={pending !== null}
        className={`${primaryButtonClass} bg-none bg-wolf-surface text-foreground border border-wolf-red/50`}
      >
        {pending === "renounce-ownership" ? "Renouncing…" : "Renounce ownership"}
      </button>
    </div>
  );
}
