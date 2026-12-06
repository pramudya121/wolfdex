import { toast } from 'sonner';
import { CHAIN_CONFIG } from '@/config/contracts';
import { decodeRpcError } from '@/lib/rpc';

interface SubmittedTransaction<Receipt> {
  wait: () => Promise<Receipt>;
}

interface MinimalReceipt {
  transactionHash: string;
}

/**
 * Sends one launchpad transaction with pending, confirmed, and failed toasts.
 * Resolves to the receipt on success, or null when the user rejected or the chain reverted.
 */
export async function sendLaunchpadTx<Receipt extends MinimalReceipt>(
  label: string,
  send: () => Promise<SubmittedTransaction<Receipt>>,
): Promise<Receipt | null> {
  const toastId = toast.loading(`${label}…`, { description: 'Confirm the transaction in your wallet.' });
  try {
    const tx = await send();
    toast.loading(`${label} submitted`, { id: toastId, description: 'Waiting for the chain to confirm…' });
    const receipt = await tx.wait();
    toast.success(`${label} confirmed`, {
      id: toastId,
      description: 'The transaction was included on-chain.',
      action: {
        label: 'View TX',
        onClick: () => window.open(`${CHAIN_CONFIG.blockExplorer}/tx/${receipt.transactionHash}`, '_blank', 'noopener,noreferrer'),
      },
    });
    return receipt;
  } catch (error) {
    toast.error(`${label} failed`, { id: toastId, description: decodeRpcError(error) });
    return null;
  }
}
