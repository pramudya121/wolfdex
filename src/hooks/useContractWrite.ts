import { useState } from 'react';
import { ethers, type ContractReceipt, type ContractTransaction } from 'ethers';
import { toast } from 'sonner';
import { useDexContext } from '@/context/DexContext';
import { sendLaunchpadTx } from '@/lib/launchpad/tx';

export type ContractWrite = (contract: ethers.Contract) => Promise<ContractTransaction>;

/** Runs state-changing calls against one contract with the connected signer and a pending key per action. */
export function useContractWrite(address: string, abi: ethers.ContractInterface, onSuccess?: () => void) {
  const { wallet } = useDexContext();
  const [pending, setPending] = useState<string | null>(null);

  const run = async (key: string, label: string, write: ContractWrite): Promise<boolean> => {
    const signer = wallet.signer;
    if (!signer) {
      toast.error('Connect your wallet first');
      return false;
    }
    setPending(key);
    try {
      const receipt = await sendLaunchpadTx<ContractReceipt>(label, () =>
        write(new ethers.Contract(address, abi, signer)),
      );
      if (!receipt) return false;
      onSuccess?.();
      return true;
    } finally {
      setPending(null);
    }
  };

  return { pending, run };
}
