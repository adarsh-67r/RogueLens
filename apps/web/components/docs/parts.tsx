import type { ReactNode } from "react";

// Typography for the docs. Flat on purpose, like the landing page: hairline borders, no cards inside cards.

export function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24 border-t border-white/[0.08] pt-12 first:border-t-0 first:pt-0">
      <h2 id={`${id}-title`} className="text-balance text-[1.75rem] font-semibold leading-[1.15] tracking-[-0.03em] sm:text-[2rem]">{title}</h2>
      <div className="mt-6 flex flex-col gap-5">{children}</div>
    </section>
  );
}

export const H3 = ({ children }: { children: ReactNode }) => (
  <h3 className="mt-4 text-lg font-semibold tracking-[-0.01em] text-foreground">{children}</h3>
);

export const P = ({ children }: { children: ReactNode }) => (
  <p className="max-w-[68ch] text-pretty text-base leading-7 text-muted">{children}</p>
);

export const C = ({ children }: { children: ReactNode }) => (
  <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[0.85em] text-foreground">{children}</code>
);

export function UL({ children }: { children: ReactNode }) {
  return <ul className="flex max-w-[68ch] list-disc flex-col gap-2 pl-5 text-base leading-7 text-muted marker:text-subtle">{children}</ul>;
}

/** A numbered list, used only where the order is the information. */
export function OL({ children }: { children: ReactNode }) {
  return <ol className="flex max-w-[68ch] list-decimal flex-col gap-2.5 pl-6 text-base leading-7 text-muted marker:tabular-nums marker:text-subtle">{children}</ol>;
}

export function Code({ children, label }: { children: string; label?: string }) {
  return (
    <figure className="overflow-hidden rounded-lg border border-white/[0.08] bg-surface">
      {label && <figcaption className="border-b border-white/[0.06] px-4 py-2 font-mono text-xs text-subtle">{label}</figcaption>}
      <pre tabIndex={0} className="overflow-x-auto px-4 py-4 font-mono text-[13px] leading-6 text-muted">{children}</pre>
    </figure>
  );
}

/** A table that scrolls sideways on a phone instead of squeezing its columns. */
export function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div tabIndex={0} className="overflow-x-auto rounded-lg border border-white/[0.08]">
      <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-white/[0.08] text-subtle">
            {head.map((h) => <th key={h} scope="col" className="px-4 py-2.5 font-medium">{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.05]">
          {rows.map((r, i) => (
            <tr key={i} className="align-top">
              {r.map((c, j) => <td key={j} className={`px-4 py-3 leading-6 ${j === 0 ? "font-medium text-foreground" : "text-muted"}`}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A note set apart by a full border and a leading word, never a stripe down one side. */
export function Note({ label = "Note", tone = "neutral", children }: { label?: string; tone?: "neutral" | "accent" | "warning"; children: ReactNode }) {
  const border = { neutral: "border-white/[0.1]", accent: "border-accent/30", warning: "border-warning/30" }[tone];
  const text = { neutral: "text-foreground", accent: "text-accent", warning: "text-warning" }[tone];
  return (
    <aside className={`max-w-[68ch] rounded-lg border ${border} px-4 py-3 text-[0.9375rem] leading-6 text-muted`}>
      <span className={`font-medium ${text}`}>{label}. </span>
      {children}
    </aside>
  );
}

/** The five steps of a response, in order, as one row of hairline cells. */
export function Steps({ items }: { items: { title: string; body: string }[] }) {
  return (
    <ol className="grid gap-px overflow-hidden rounded-lg border border-white/[0.08] bg-white/[0.08] sm:grid-cols-5">
      {items.map((s, i) => (
        <li key={s.title} className="bg-background px-4 py-4">
          <span className="text-xs tabular-nums text-subtle">{i + 1}</span>
          <p className="mt-1 font-medium text-foreground">{s.title}</p>
          <p className="mt-1.5 text-[0.8125rem] leading-5 text-muted">{s.body}</p>
        </li>
      ))}
    </ol>
  );
}
