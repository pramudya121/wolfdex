import { toast } from "sonner";
import { CHAIN_CONFIG } from "@/config/contracts";
import { decodeRpcError } from "@/lib/rpc";

interface SubmittedTransaction<Receipt> {
  hash?: string;
  wait: () => Promise<Receipt>;
}

interface MinimalReceipt {
  transactionHash: string;
  status?: number;
}

type TransactionOutcome<Receipt> =
  | { kind: "confirmed"; receipt: Receipt }
  | { kind: "failed" }
  | { kind: "unknown"; hash?: string };

export function classifyTransactionError<Receipt extends MinimalReceipt>(
  error: unknown,
  submitted: boolean,
  hash?: string,
): TransactionOutcome<Receipt> {
  if (!submitted) return { kind: "failed" };
  const details =
    error && typeof error === "object"
      ? (error as { code?: string; cancelled?: boolean; receipt?: Receipt })
      : {};
  if (details.code === "TRANSACTION_REPLACED" && details.receipt) {
    if (!details.cancelled && details.receipt.status === 1) {
      return { kind: "confirmed", receipt: details.receipt };
    }
    if (details.cancelled || details.receipt.status === 0) return { kind: "failed" };
  }
  if (details.receipt?.status === 0) return { kind: "failed" };
  return { kind: "unknown", hash: details.receipt?.transactionHash || hash };
}

function explorerAction(hash: string) {
  return {
    label: "View TX",
    onClick: () =>
      window.open(`${CHAIN_CONFIG.blockExplorer}/tx/${hash}`, "_blank", "noopener,noreferrer"),
  };
}

export async function sendLaunchpadTx<Receipt extends MinimalReceipt>(
  label: string,
  send: () => Promise<SubmittedTransaction<Receipt>>,
): Promise<Receipt | null> {
  const toastId = toast.loading(`${label}…`, {
    description: "Confirm the transaction in your wallet.",
  });
  let submitted = false;
  let hash: string | undefined;
  const confirm = (receipt: Receipt) => {
    toast.success(`${label} confirmed`, {
      id: toastId,
      description: "The transaction was included on-chain.",
      action: explorerAction(receipt.transactionHash),
    });
    return receipt;
  };

  try {
    const tx = await send();
    submitted = true;
    hash = tx.hash;
    toast.loading(`${label} submitted`, {
      id: toastId,
      description: "Waiting for the chain to confirm…",
    });
    const receipt = await tx.wait();
    if (receipt.status === 0) {
      toast.error(`${label} failed`, {
        id: toastId,
        description: "The transaction reverted on-chain.",
        action: explorerAction(receipt.transactionHash),
      });
      return null;
    }
    return confirm(receipt);
  } catch (error) {
    const outcome = classifyTransactionError<Receipt>(error, submitted, hash);
    if (outcome.kind === "confirmed") return confirm(outcome.receipt);
    if (outcome.kind === "unknown") {
      toast.warning(`${label} status unknown`, {
        id: toastId,
        duration: Infinity,
        description:
          "The transaction was submitted, but confirmation could not be verified. Check your wallet or the explorer before trying again to avoid a duplicate transaction.",
        ...(outcome.hash ? { action: explorerAction(outcome.hash) } : {}),
      });
    } else {
      toast.error(`${label} failed`, { id: toastId, description: decodeRpcError(error) });
    }
    return null;
  }
}
