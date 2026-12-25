import { cn } from "@/lib/utils";

const AVATAR_TINTS = [
  "bg-wolf-pink/20 text-wolf-pink",
  "bg-wolf-cyan/20 text-wolf-cyan",
  "bg-wolf-gold/20 text-wolf-gold",
  "bg-wolf-purple/20 text-wolf-purple",
  "bg-wolf-green/20 text-wolf-green",
];

export function shortAddress(wallet: string) {
  return `${wallet.slice(0, 6)}…${wallet.slice(-4)}`;
}

export function WalletAvatar({ wallet, className }: { wallet: string; className?: string }) {
  const tint = AVATAR_TINTS[Number.parseInt(wallet.slice(-2), 16) % AVATAR_TINTS.length];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-mono font-black uppercase",
        tint,
        className,
      )}
    >
      {wallet.slice(2, 4)}
    </span>
  );
}
