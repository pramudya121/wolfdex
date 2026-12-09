import { CHAIN_CONFIG, CONTRACTS } from "@/config/contracts";
import { useDexContext } from "@/context/DexContext";
import { useContractOwner } from "@/hooks/useLaunchpad";
import { sameAddress } from "@/lib/launchpad/format";

export function useLaunchpadAdmin() {
  const { wallet } = useDexContext();
  const factory = useContractOwner(CONTRACTS.LAUNCHPAD_FACTORY);
  const fees = useContractOwner(CONTRACTS.FEE_MANAGER);
  const referrals = useContractOwner(CONTRACTS.REFERRAL_SYSTEM);
  const locker = useContractOwner(CONTRACTS.LP_LOCKER);
  const antiBot = useContractOwner(CONTRACTS.ANTI_BOT_MANAGER);
  const connected = wallet.isConnected && wallet.chainId === CHAIN_CONFIG.chainId;
  const owns = (owner?: string | null) => connected && sameAddress(owner, wallet.address);
  const access = {
    factory: owns(factory.data),
    fees: owns(fees.data),
    referrals: owns(referrals.data),
    "lp-locker": owns(locker.data),
    "anti-bot": owns(antiBot.data),
  };
  return { access, isAdmin: Object.values(access).some(Boolean) };
}
