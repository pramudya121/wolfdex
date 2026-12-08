import { useEffect, useState } from "react";
import { CHAIN_CONFIG } from "@/config/contracts";

export default function LaunchPreview({
  name,
  symbol,
  logoFile,
}: {
  name: string;
  symbol: string;
  logoFile: File | null;
}) {
  const [logoUrl, setLogoUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!logoFile) {
      setLogoUrl(null);
      return;
    }
    const url = URL.createObjectURL(logoFile);
    setLogoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [logoFile]);
  return (
    <aside className="min-w-0">
      <h2 className="mb-3 text-xs font-bold uppercase tracking-widest text-muted-foreground">
        Live preview
      </h2>
      <div className="rounded-2xl border border-wolf-border/50 bg-wolf-surface p-3 text-foreground">
        <div className="flex aspect-square flex-col justify-between rounded-xl border border-wolf-border/50 bg-sky-950 p-3 text-sky-50">
          <div className="flex items-start justify-between text-xs font-bold">
            <span className="rounded bg-sky-600 px-2 py-1">{CHAIN_CONFIG.symbol}</span>
            <span className="rounded bg-background px-2 py-1 text-foreground">New</span>
          </div>
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={`${name.trim() || "Token"} logo preview`}
              className="size-20 self-center rounded-2xl object-cover"
            />
          ) : (
            <span className="self-center text-4xl font-black">
              {symbol.trim() ? symbol.trim().slice(0, 3).toUpperCase() : "?"}
            </span>
          )}
          <span aria-hidden="true">&nbsp;</span>
        </div>
        <div className="px-1 pt-4">
          <p className="break-words font-bold">{name.trim() || "Token Name"}</p>
          <p className="text-sm text-muted-foreground">
            ${symbol.trim().toUpperCase() || "SYMBOL"}
          </p>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
          {[
            ["Market cap", "Available after launch"],
            ["Initial price", "Available after launch"],
            ["Supply", "Set by contract"],
            ["Curve", "Automatic"],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg bg-background/60 p-2">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-1 font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <p className="mt-3 rounded-xl border border-wolf-border/40 bg-wolf-surface/50 p-3 text-xs leading-relaxed text-muted-foreground">
        Price and supply are read from the deployed contract, not estimated before launch.
      </p>
    </aside>
  );
}
