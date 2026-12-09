import Link from "next/link";
import type { ReactNode } from "react";

type Tone = "neutral" | "accent" | "success" | "warning" | "danger";
const TONES: Record<Tone, string> = {
  neutral: "border-border text-muted",
  accent: "border-accent/40 bg-accent/10 text-accent",
  success: "border-success/40 bg-success/10 text-success",
  warning: "border-warning/40 bg-warning/10 text-warning",
  danger: "border-danger/40 bg-danger/10 text-danger",
};

export function Badge({ tone = "neutral", children, dot }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 font-mono text-[11px] leading-none whitespace-nowrap ${TONES[tone]}`}>
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

const STATUS_TONE: Record<string, Tone> = {
  ALLOW: "success", BLOCK: "danger", REQUIRE_APPROVAL: "warning",
  OPEN: "danger", INVESTIGATING: "accent", AWAITING_APPROVAL: "warning", CONTAINED: "success", RESOLVED: "neutral", DISMISSED: "neutral",
  PENDING: "warning", APPROVED: "accent", REJECTED: "neutral", EXPIRED: "neutral", EXECUTED: "success", FAILED: "danger",
  RUNNING: "accent", QUEUED: "neutral", SUCCEEDED: "success", COMPLETE: "success", PARTIAL: "warning", INCONCLUSIVE: "warning", CANCELLED: "neutral",
  HIGH: "danger", MEDIUM: "warning", LOW: "neutral",
  REFUND_APPROVED: "accent", REFUND_DENIED: "neutral", ESCALATED: "warning",
  ELIGIBLE: "success", INELIGIBLE: "danger", AMBIGUOUS: "warning",
  SUPPORTED_DIFFERENCE: "danger", NO_DIFFERENCE: "neutral",
  CONFIRMED_CORRECT: "success", CONFIRMED_INCORRECT: "danger", UNKNOWN: "neutral",
};

/** Renders backend enum values as-is; color only encodes what the API returned. */
export function Status({ value }: { value: string | null | undefined }) {
  if (!value) return <Badge>—</Badge>;
  return <Badge tone={STATUS_TONE[value] ?? "neutral"} dot={value === "RUNNING" || value === "INVESTIGATING"}>{value.replaceAll("_", " ").toLowerCase()}</Badge>;
}

export function Card({ title, action, children, className = "" }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-border bg-surface ${className}`}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
          <h2 className="text-[13px] font-medium text-foreground">{title}</h2>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function PageHeader({ eyebrow, title, meta, actions }: { eyebrow?: ReactNode; title: ReactNode; meta?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-xs text-subtle">{eyebrow}</div>}
        <h1 className="text-xl font-semibold tracking-tight text-balance">{title}</h1>
        {meta && <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Button({
  children, onClick, variant = "secondary", disabled, type = "button", busy,
}: { children: ReactNode; onClick?: () => void; variant?: "primary" | "secondary" | "danger" | "ghost"; disabled?: boolean; type?: "button" | "submit"; busy?: boolean }) {
  const v = {
    primary: "bg-foreground text-background hover:bg-white/85",
    secondary: "border border-border hover:border-subtle hover:bg-surface-elevated",
    danger: "bg-danger text-white hover:bg-danger/85",
    ghost: "text-muted hover:text-foreground",
  }[variant];
  return (
    <button type={type} onClick={onClick} disabled={disabled || busy} className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors ${v}`}>
      {busy && <span className="size-3 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-4 py-10 text-center">
      <p className="text-sm text-foreground">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-sm text-xs text-muted text-pretty">{children}</div>}
    </div>
  );
}

export function ErrorNote({ error }: { error: Error | null }) {
  if (!error) return null;
  return (
    <div role="alert" className="mb-4 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
      {error.message}
    </div>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return <div className="py-16 text-center text-xs text-subtle" aria-live="polite">{label}…</div>;
}

export function Ref({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className="font-mono text-[12px] text-accent hover:underline">{children}</Link>;
}

export function Stat({ label, value, tone, hint }: { label: string; value: ReactNode; tone?: "danger" | "warning" | "success"; hint?: ReactNode }) {
  const color = tone ? { danger: "text-danger", warning: "text-warning", success: "text-success" }[tone] : "text-foreground";
  return (
    <div className="px-4 py-3">
      <div className="text-xs text-muted">{label}</div>
      <div className={`mt-1 font-mono text-2xl tabular-nums ${color}`}>{value}</div>
      {hint && <div className="mt-0.5 text-[11px] text-subtle">{hint}</div>}
    </div>
  );
}
