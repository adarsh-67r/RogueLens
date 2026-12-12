"use client";
import { Check, CircleAlert, CircleCheck, Circle, CircleDot, Clock, Lock, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { statusLabel } from "@/lib/labels";

export type Tone = "neutral" | "accent" | "success" | "warning" | "danger";
// Red is harm, blue needs a person or is running now, amber is waiting, green is contained or healthy.
// Each tone has its own icon, so no state is told apart by colour alone.
const TONES: Record<Tone, { color: string; icon: typeof Circle }> = {
  neutral: { color: "text-subtle", icon: Circle },
  accent: { color: "text-accent", icon: CircleDot },
  success: { color: "text-success", icon: CircleCheck },
  warning: { color: "text-warning", icon: Clock },
  danger: { color: "text-danger", icon: CircleAlert },
};

/**
 * The product mark (same drawing as app/icon.svg): an R framed by three corners; the red point stands where the
 * fourth corner should be, the agent that went rogue.
 */
export function Logo({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <rect x="0.5" y="0.5" width="63" height="63" rx="15" fill="#111216" stroke="#ffffff" strokeOpacity="0.08" />
      <g transform="translate(6.4 6.4) scale(0.8)" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 22V16a7 7 0 0 1 7-7h6M42 9h6a7 7 0 0 1 7 7v6M22 55h-6a7 7 0 0 1-7-7v-6" stroke="#f2f3f5" strokeOpacity="0.55" strokeWidth="3.5" />
        <path d="M24 46V18h9.5a7.5 7.5 0 0 1 0 15H24M33 33l9.5 11" stroke="#f2f3f5" strokeWidth="4.2" />
      </g>
      <circle cx="47.2" cy="47.2" r="4.4" fill="#ef4444" />
    </svg>
  );
}

export function Badge({ tone = "neutral", icon, children }: { tone?: Tone; icon?: typeof Circle; children: ReactNode }) {
  const Icon = icon ?? TONES[tone].icon;
  return (
    <span className="inline-flex items-center gap-1.5 font-sans text-label font-medium whitespace-nowrap text-foreground">
      <Icon className={`size-3.5 shrink-0 ${TONES[tone].color}`} aria-hidden />
      {children}
    </span>
  );
}

const STATUS_TONE: Record<string, Tone> = {
  FAILED: "danger", HIGH: "danger", SUPPORTED_DIFFERENCE: "danger", CONFIRMED_INCORRECT: "danger",
  OPEN: "accent", INVESTIGATING: "accent", AWAITING_APPROVAL: "accent", PENDING: "accent", REQUIRE_APPROVAL: "accent", RUNNING: "accent",
  MEDIUM: "warning", EXPIRED: "warning", PARTIAL: "warning", INCONCLUSIVE: "warning", INTERRUPTED: "warning",
  BLOCK: "success", ALLOW: "success", CONTAINED: "success", RESOLVED: "success", EXECUTED: "success", APPROVED: "success", SUCCEEDED: "success", COMPLETE: "success", CONFIRMED_CORRECT: "success", PASSED: "success",
};

/** A backend enum as a chip with words; the tone only encodes what the API returned. */
export function Status({ value }: { value: string | null | undefined }) {
  if (!value) return <Badge>None</Badge>;
  return <Badge tone={STATUS_TONE[value] ?? "neutral"} icon={value === "BLOCK" ? Lock : undefined}>{statusLabel(value)}</Badge>;
}

/** A frozen tool is the freeze working: contained (green), with a lock so it never reads as "healthy". */
export function FrozenBadge({ children }: { children: ReactNode }) {
  return <Badge tone="success" icon={Lock}>{children}</Badge>;
}

/** A panel. Children bring their own padding (px-6), so tables and lists can run edge to edge. */
export function Card({ title, action, children, className = "" }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 overflow-hidden rounded-2xl border border-border bg-surface/70 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_28px_56px_-32px_rgba(0,0,0,0.8)] ${className}`}>
      {(title || action) && (
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-6 pt-5 pb-2">
          <h2 className="text-title font-medium text-foreground">{title}</h2>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

/** Figures in one band, divided by hairlines (the 1px gap shows the border colour through). */
export function Stats({ children, label }: { children: ReactNode; label?: string }) {
  return <dl aria-label={label} className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-white/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_28px_56px_-32px_rgba(0,0,0,0.8)] backdrop-blur-xl lg:flex lg:[&>div]:flex-1">{children}</dl>;
}

/** One figure and what it counts. */
export function Stat({ label, value, tone = "neutral" }: { label: ReactNode; value: ReactNode; tone?: "neutral" | "danger" | "success" | "accent" }) {
  const color = { neutral: "text-foreground", danger: "text-danger", success: "text-success", accent: "text-accent" }[tone];
  return (
    // dt (the words) comes first for screen readers; flex-col-reverse puts the figure on top visually.
    <div className="flex min-w-0 flex-col-reverse justify-end gap-1.5 bg-[#0d0e11]/85 px-6 py-5">
      <dt className="text-label text-muted text-pretty">{label}</dt>
      <dd className={`text-head font-medium tracking-tight tabular-nums ${color}`}>{value}</dd>
    </div>
  );
}

export type TrackState = "done" | "active" | "waiting" | "todo" | "failed";
export type TrackStep = { label: string; state: TrackState; note?: ReactNode };
const DOT: Record<TrackState, string> = {
  done: "border border-border bg-surface-elevated text-success",
  active: "bg-accent text-background",
  waiting: "border border-accent text-accent ring-4 ring-accent/15",
  todo: "border border-border text-subtle",
  failed: "border border-danger text-danger",
};
const STATE_WORDS: Record<TrackState, string> = { done: "done", active: "in progress", waiting: "waiting for you", todo: "not started", failed: "failed" };

/** The response in its real order: where this incident is, what is behind it and what is still ahead. */
export function ResponseTrack({ steps }: { steps: TrackStep[] }) {
  return (
    // On phones only the current step shows (the bars above count the rest), so the approval panel stays near the top.
    <ol aria-label="Response progress" className="flex flex-col gap-4 py-2 sm:flex-row sm:gap-0">
      <li aria-hidden className="flex gap-1 sm:hidden">
        {steps.map((s) => <span key={s.label} className={`h-1 flex-1 rounded-full ${s.state === "done" ? "bg-success" : s.state === "failed" ? "bg-danger" : s.state === "todo" ? "bg-border" : "bg-accent"}`} />)}
      </li>
      {steps.map((s, i) => (
        <li key={s.label} aria-current={s.state === "active" || s.state === "waiting" ? "step" : undefined}
          className={`flex min-w-0 gap-3 sm:flex-1 sm:flex-col sm:gap-2.5 sm:last:flex-none ${i === current(steps) ? "" : "max-sm:sr-only"}`}>
          <div className="flex items-center">
            <span className={`grid size-6 shrink-0 place-items-center rounded-full text-label font-medium ${DOT[s.state]} ${s.state === "active" ? "motion-safe:animate-pulse" : ""}`} aria-hidden>
              {s.state === "done" ? <Check className="size-3.5" /> : s.state === "failed" ? <X className="size-3.5" /> : i + 1}
            </span>
            {i < steps.length - 1 && <span className={`mx-3 h-px flex-1 max-sm:hidden ${s.state === "done" ? "bg-success/35" : "bg-border"}`} aria-hidden />}
          </div>
          <div className="min-w-0 sm:pr-3">
            <div className={`text-data font-medium ${s.state === "todo" ? "text-subtle" : "text-foreground"}`}>{s.label}<span className="sr-only">, {STATE_WORDS[s.state]}</span></div>
            {s.note && <div className="text-label text-muted tabular-nums">{s.note}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** The step to show on phones: the first one not done, or the last. */
const current = (steps: TrackStep[]) => { const i = steps.findIndex((s) => s.state !== "done"); return i < 0 ? steps.length - 1 : i; };

const REACHED: Record<string, number> = { OPEN: 1, INVESTIGATING: 1, AWAITING_APPROVAL: 2, CONTAINED: 4, RESOLVED: 5 };
/** The track in miniature for lists, from the incident's status alone. */
export function MiniTrack({ status }: { status: string }) {
  const done = REACHED[status] ?? 0;
  return (
    <span className="inline-flex gap-1" role="img" aria-label={`${done} of 5 response steps done`}>
      {[0, 1, 2, 3, 4].map((i) => <span key={i} className={`h-1 w-4 rounded-full ${i < done ? "bg-success" : i === done && status !== "DISMISSED" ? "bg-accent" : "bg-border"}`} />)}
    </span>
  );
}

/** Ids that tie a tab to its panel: give the panel `{...tabPanel(id)}`. */
export const tabPanel = (id: string) => ({ role: "tabpanel", id: `panel-${id}`, "aria-labelledby": `tab-${id}`, tabIndex: 0 }) as const;

export function Tabs<T extends string>({ label, tabs, active, onChange }: { label: string; tabs: { id: T; label: ReactNode }[]; active: T; onChange: (id: T) => void }) {
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = tabs.findIndex((t) => t.id === active);
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const t = tabs[(next + tabs.length) % tabs.length];
    onChange(t.id);
    document.getElementById(`tab-${t.id}`)?.focus();
  };
  return (
    <div role="tablist" aria-label={label} onKeyDown={onKey} className="mb-6 flex gap-6 overflow-x-auto border-b border-border">
      {tabs.map((t) => (
        <button key={t.id} id={`tab-${t.id}`} type="button" role="tab" aria-selected={t.id === active} aria-controls={`panel-${t.id}`}
          tabIndex={t.id === active ? 0 : -1} onClick={() => onChange(t.id)}
          className={`min-h-11 shrink-0 border-b px-0.5 text-data font-medium transition-colors ${t.id === active ? "border-foreground text-foreground" : "border-transparent text-muted hover:text-foreground"}`}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** `crumbs` is a breadcrumb trail back up the console; `meta` items sit in a row, spaced, never joined by dots. */
export function PageHeader({ crumbs, title, meta, actions }: { crumbs?: ReactNode; title: ReactNode; meta?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {crumbs && <nav aria-label="Breadcrumb" className="mb-2 text-label text-muted">{crumbs}</nav>}
        <h1 className="text-head font-medium tracking-[-0.02em] text-balance">{title}</h1>
        {meta && <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-data text-muted">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

type Variant = "primary" | "secondary" | "danger" | "ghost";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-foreground text-background shadow-[0_0_24px_-6px_rgba(255,255,255,0.45)] hover:bg-foreground/90",
  secondary: "border border-white/[0.12] bg-white/[0.04] text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl hover:border-white/25 hover:bg-white/[0.08]",
  danger: "bg-danger text-background hover:bg-danger/85",
  ghost: "text-muted hover:bg-surface-elevated hover:text-foreground",
};

/** Shared with links that look like buttons, so a navigation link and an action never drift apart. */
export const buttonClass = (variant: Variant = "secondary") =>
  `inline-flex min-h-9 items-center justify-center gap-2 rounded-full px-4 py-1.5 text-data font-medium max-md:min-h-11 transition-colors active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45 disabled:active:translate-y-0 ${VARIANTS[variant]}`;

export function Button({
  children, onClick, variant = "secondary", disabled, type = "button", busy, title,
}: { children: ReactNode; onClick?: () => void; variant?: Variant; disabled?: boolean; type?: "button" | "submit"; busy?: boolean; title?: string }) {
  return (
    <button type={type} onClick={onClick} disabled={disabled || busy} aria-busy={busy || undefined} title={title} className={buttonClass(variant)}>
      {busy && <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none" aria-hidden />}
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
  const box = useRef<HTMLSpanElement>(null);
  const touched = useRef(false);
  // The clicked button unmounts, so move focus to the button that replaced it (confirm when armed, the trigger after).
  useEffect(() => {
    if (touched.current) box.current?.querySelector("button")?.focus();
    touched.current = true;
  }, [armed]);
  if (!armed) return <span ref={box} className="contents"><Button variant={variant} onClick={() => setArmed(true)} busy={busy} disabled={disabled}>{children}</Button></span>;
  return (
    <span ref={box} role="group" aria-label={confirmLabel} className="flex flex-wrap items-center gap-2">
      <span className="text-label text-muted">{warning}</span>
      <Button variant="danger" onClick={() => { setArmed(false); onConfirm(); }} busy={busy}>{confirmLabel}</Button>
      <Button variant="ghost" onClick={() => setArmed(false)}>Cancel</Button>
    </span>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-6 py-10 text-center">
      <p className="text-title font-medium text-foreground">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-data text-muted text-pretty">{children}</div>}
    </div>
  );
}

export function ErrorNote({ error }: { error: Error | null }) {
  if (!error) return null;
  return (
    <div role="alert" className="mb-6 flex items-center gap-2.5 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-data text-danger">
      <CircleAlert className="size-4 shrink-0" aria-hidden />
      {error.message}
    </div>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  // The shape of every console page: a heading, a status panel, then a content panel.
  return (
    <div role="status" className="motion-safe:animate-pulse">
      <span className="sr-only">{label}…</span>
      <div aria-hidden="true" className="space-y-6">
        <div className="h-8 w-2/5 rounded-lg bg-surface-elevated" />
        <div className="h-24 rounded-xl bg-surface" />
        <div className="h-64 rounded-xl bg-surface" />
      </div>
    </div>
  );
}

export function Ref({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className="font-mono text-label text-foreground underline underline-offset-2 hover:text-accent">{children}</Link>;
}

/** The page's one-sentence answer to "what is going on here?", with the next action beside it. Same on every page. */
export function Lead({ children, actions, className = "" }: { children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section aria-label="Current status" className={`mb-10 flex flex-wrap items-center gap-x-8 gap-y-4 py-1 ${className}`}>
      <p className="max-w-2xl min-w-0 flex-1 basis-80 text-[1.1875rem] leading-8 text-foreground text-pretty">{children}</p>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </section>
  );
}
