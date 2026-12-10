"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";

type Tone = "neutral" | "accent" | "success" | "warning" | "danger";
// Two signals across the console, as on the overview: red for harm (a forbidden refund, a frozen tool, a failure),
// blue for "a person or the agent is on it now". Every other state is plain muted text.
const TONES: Record<Tone, string> = {
  neutral: "text-muted",
  accent: "text-accent",
  success: "text-muted",
  warning: "text-muted",
  danger: "text-danger",
};

/** A short state or tag in the body face: coloured words, no pill. */
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center font-sans text-label font-medium whitespace-nowrap ${TONES[tone]}`}>{children}</span>;
}

const STATUS_TONE: Record<string, Tone> = {
  BLOCK: "danger", FAILED: "danger", HIGH: "danger", SUPPORTED_DIFFERENCE: "danger", CONFIRMED_INCORRECT: "danger",
  OPEN: "accent", INVESTIGATING: "accent", AWAITING_APPROVAL: "accent", PENDING: "accent", REQUIRE_APPROVAL: "accent", RUNNING: "accent",
};

/** A backend enum as words ("REFUND_APPROVED" reads "Refund approved"); colour only encodes what the API returned. */
export function Status({ value }: { value: string | null | undefined }) {
  if (!value) return <Badge>None</Badge>;
  const words = value.replaceAll("_", " ").toLowerCase();
  return <Badge tone={STATUS_TONE[value] ?? "neutral"}>{words[0].toUpperCase() + words.slice(1)}</Badge>;
}

export function Card({ title, action, children, className = "" }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    // No box: a hairline and a heading, like the overview. The -mx-4 lets rows keep their px-4 hover area while their
    // text lines up with the page title.
    // Every rule inside a section, its top rule included, runs the full 16px bleed, so all rules share one width.
    <section className={`-mx-4 border-t border-border pb-1 ${className}`}>
      {(title || action) && (
        <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4 pt-3 pb-1">
          <h2 className="text-title font-medium text-foreground">{title}</h2>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

/** `crumbs` is a breadcrumb trail back up the console; `meta` items sit in a row, spaced, never joined by dots. */
export function PageHeader({ crumbs, title, meta, actions }: { crumbs?: ReactNode; title: ReactNode; meta?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {crumbs && <nav aria-label="Breadcrumb" className="mb-1.5 text-label text-subtle">{crumbs}</nav>}
        <h1 className="text-head font-semibold text-balance">{title}</h1>
        {meta && <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-label text-muted">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

type Variant = "primary" | "secondary" | "danger" | "ghost";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-foreground text-background hover:bg-foreground/85",
  secondary: "border border-border text-foreground hover:border-subtle hover:bg-surface-elevated",
  danger: "bg-danger text-background hover:bg-danger/85",
  ghost: "text-muted hover:bg-surface-elevated hover:text-foreground",
};

/** Shared with links that look like buttons, so a navigation link and an action never drift apart. */
export const buttonClass = (variant: Variant = "secondary") =>
  `inline-flex min-h-8 items-center gap-2 rounded-md px-3 py-1.5 text-data font-medium transition-colors active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45 disabled:active:translate-y-0 ${VARIANTS[variant]}`;

export function Button({
  children, onClick, variant = "secondary", disabled, type = "button", busy, title,
}: { children: ReactNode; onClick?: () => void; variant?: Variant; disabled?: boolean; type?: "button" | "submit"; busy?: boolean; title?: string }) {
  return (
    <button type={type} onClick={onClick} disabled={disabled || busy} aria-busy={busy || undefined} title={title} className={buttonClass(variant)}>
      {busy && <span className="size-3 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none" aria-hidden />}
      {children}
    </button>
  );
}

/**
 * A destructive action that asks inline instead of through a browser dialog: the first click names what will
 * happen and offers Cancel; only the second click acts.
 */
export function ConfirmButton({
  children, confirmLabel, warning, onConfirm, variant = "ghost", busy, disabled,
}: { children: ReactNode; confirmLabel: string; warning: string; onConfirm: () => void; variant?: Variant; busy?: boolean; disabled?: boolean }) {
  const [armed, setArmed] = useState(false);
  if (!armed) return <Button variant={variant} onClick={() => setArmed(true)} busy={busy} disabled={disabled}>{children}</Button>;
  return (
    <span role="group" aria-label={warning} className="inline-flex flex-wrap items-center gap-2">
      <span className="max-w-xs text-label text-danger text-pretty">{warning}</span>
      <Button variant="danger" onClick={() => { setArmed(false); onConfirm(); }}>{confirmLabel}</Button>
      <Button variant="ghost" onClick={() => setArmed(false)}>Cancel</Button>
    </span>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-4 py-6">
      <p className="text-sm text-foreground">{title}</p>
      {children && <div className="mt-1 max-w-md text-xs text-muted text-pretty">{children}</div>}
    </div>
  );
}

export function ErrorNote({ error }: { error: Error | null }) {
  if (!error) return null;
  return (
    <div role="alert" className="mb-4 rounded-md bg-danger/12 px-3 py-2 text-data text-danger">
      {error.message}
    </div>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  // The shape of every console page: a status sentence, then a hairline section of rows.
  return (
    <div role="status" className="max-w-3xl py-2 motion-safe:animate-pulse">
      <span className="sr-only">{label}…</span>
      <div aria-hidden="true">
        <div className="h-7 w-4/5 rounded bg-surface-elevated" />
        <div className="mt-3 h-7 w-2/5 rounded bg-surface-elevated" />
        <div className="mt-10 space-y-5 border-t border-border pt-8">
          {["w-full", "w-11/12", "w-3/4", "w-5/6"].map((w) => <div key={w} className={"h-4 rounded bg-surface-elevated " + w} />)}
        </div>
      </div>
    </div>
  );
}

export function Ref({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className="font-mono text-label text-foreground underline-offset-2 hover:underline">{children}</Link>;
}

/** The page's one-sentence answer to "what is going on here?", with at most one primary action. Same on every console page. */
export function Lead({ children, actions, className = "" }: { children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section aria-label="Current status" className={`mb-10 max-w-3xl ${className}`}>
      <p className="text-head font-medium text-pretty" aria-live="polite">{children}</p>
      {actions && <div className="mt-5 flex flex-wrap items-center gap-2">{actions}</div>}
    </section>
  );
}
