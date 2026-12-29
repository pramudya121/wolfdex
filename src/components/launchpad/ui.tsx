import { useEffect, useState, type ReactNode } from "react";

export const FALLBACK_TOKEN_LOGO = "/images/wdex-logo.png";

export function TokenLogoImage({
  src,
  alt,
  className = "",
  loading = "lazy",
}: {
  src?: string | null;
  alt: string;
  className?: string;
  loading?: "lazy" | "eager";
}) {
  const normalizedSrc = src?.trim() || FALLBACK_TOKEN_LOGO;
  const [currentSrc, setCurrentSrc] = useState(normalizedSrc);

  useEffect(() => {
    setCurrentSrc(normalizedSrc);
  }, [normalizedSrc]);

  return (
    <img
      src={currentSrc}
      alt={alt}
      loading={loading}
      onError={() => {
        if (currentSrc !== FALLBACK_TOKEN_LOGO) {
          setCurrentSrc(FALLBACK_TOKEN_LOGO);
        }
      }}
      className={className}
    />
  );
}

export const inputClass =
  "mt-1 w-full px-4 py-3 rounded-xl bg-wolf-dark text-foreground border border-wolf-border focus:border-wolf-red/60 focus:outline-none text-base font-mono disabled:cursor-not-allowed disabled:text-muted-foreground";

export const primaryButtonClass =
  "w-full px-4 py-3 rounded-xl font-semibold bg-gradient-to-r from-wolf-red to-wolf-pink text-white transition-opacity hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed";

export const secondaryButtonClass =
  "px-4 py-2 rounded-xl text-sm font-medium bg-wolf-surface hover:bg-wolf-surface-hover border border-wolf-border/40 transition-colors disabled:opacity-50 disabled:cursor-not-allowed";

type BadgeTone = "neutral" | "live" | "graduated" | "warn";
const BADGE_TONE: Record<BadgeTone, string> = {
  neutral: "bg-wolf-surface text-muted-foreground border-wolf-border/40",
  live: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  graduated: "bg-wolf-pink/15 text-wolf-pink border-wolf-pink/30",
  warn: "bg-amber-500/15 text-amber-400 border-amber-500/30",
};

export function Badge({ tone = "neutral", children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold border ${BADGE_TONE[tone]}`}
    >
      {children}
    </span>
  );
}

type NoticeTone = "info" | "warn" | "error" | "success";
const NOTICE_TONE: Record<NoticeTone, string> = {
  info: "bg-wolf-surface/60 border-wolf-border/40 text-foreground",
  warn: "bg-amber-500/10 border-amber-500/30 text-amber-200",
  error: "bg-wolf-red/10 border-wolf-red/40 text-foreground",
  success: "bg-emerald-500/10 border-emerald-500/30 text-emerald-200",
};

export function Notice({ tone = "info", children }: { tone?: NoticeTone; children: ReactNode }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-xl border px-4 py-3 text-sm leading-relaxed ${NOTICE_TONE[tone]}`}
    >
      {children}
    </div>
  );
}

export function Panel({
  title,
  description,
  icon,
  actions,
  children,
  className = "",
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-3xl border border-wolf-border/40 bg-wolf-surface p-5 text-foreground sm:p-6 min-w-0 ${className}`}
    >
      <header className="flex items-start gap-3 mb-5">
        {icon && (
          <div
            className="w-10 h-10 rounded-xl bg-wolf-surface flex items-center justify-center text-lg shrink-0"
            aria-hidden="true"
          >
            {icon}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">{title}</h2>
          {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
        </div>
        {actions && <div className="shrink-0">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

export function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label
        htmlFor={id}
        className="text-xs text-muted-foreground font-medium uppercase tracking-wide"
      >
        {label}
      </label>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground mt-1">{hint}</p>}
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-xl bg-wolf-surface/60 border border-wolf-border/30 p-3 min-w-0">
      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="font-bold text-sm mt-1 truncate">{value}</dd>
      {hint && <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{hint}</p>}
    </div>
  );
}

export function ProgressBar({ value, label }: { value: number | null; label: string }) {
  return (
    <div>
      <div className="flex justify-between text-xs text-muted-foreground mb-1.5">
        <span>{label}</span>
        <span className="font-mono">{value === null ? "—" : `${value.toFixed(2)}%`}</span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value ?? undefined}
        className="h-2 rounded-full bg-wolf-surface overflow-hidden"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-wolf-red to-wolf-pink transition-[width] duration-500"
          style={{ width: `${Math.max(0, Math.min(100, value ?? 0))}%` }}
        />
      </div>
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-xl bg-wolf-surface/70 ${className}`}
      aria-hidden="true"
    />
  );
}
