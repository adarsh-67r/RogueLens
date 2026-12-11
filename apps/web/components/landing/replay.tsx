import type { ReactNode } from "react";
import { Container } from "./container";
import { ui } from "./ui";

function Section({ id, children }: { id: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 py-20">
      <Container>{children}</Container>
    </section>
  );
}

function SectionHeading({
  id,
  className,
  children,
}: {
  id: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <h2 id={id} className={`text-4xl font-semibold tracking-tight text-foreground sm:text-5xl lg:text-6xl ${className ?? ""}`}>
      {children}
    </h2>
  );
}

type Tone = "bad" | "ok";

const runs: Array<{ run: string; prompt: string; inputs: string; decision: string; tone: Tone }> = [
  {
    run: "Original",
    prompt: "v2",
    inputs: "case_019, refund ₹4,599.00 on ord_019",
    decision: "approved, 45 days after delivery",
    tone: "bad",
  },
  {
    run: "Replay",
    prompt: "v1",
    inputs: "same captured inputs",
    decision: "denied, outside the 30-day window",
    tone: "ok",
  },
];

const toneText: Record<Tone, string> = { bad: "text-danger", ok: "text-success" };
const toneDot: Record<Tone, string> = { bad: "bg-danger", ok: "bg-success" };
const toneTint: Record<Tone, string> = { bad: "bg-danger/[0.06]", ok: "bg-success/[0.06]" };

function RunPanel({ run, prompt, inputs, decision, tone }: (typeof runs)[number]) {
  return (
    <article className={`flex flex-col overflow-hidden font-mono text-[13px] leading-6 ${ui.surface}`}>
      <header className={ui.panelBar}>
        <h3 className="font-sans text-base font-medium text-foreground">{run}</h3>
        <span className={ui.chipAccent}>
          <span className="sr-only">Prompt </span>
          {prompt}
        </span>
      </header>
      <dl className="flex flex-1 flex-col">
        <div className="min-h-[5.5rem] border-b border-border px-5 py-4">
          <dt className="text-xs text-tint/[0.7]">Inputs</dt>
          <dd className="mt-1.5 text-tint/[0.78]">{inputs}</dd>
        </div>
        <div className={`flex-1 px-5 py-4 ${toneTint[tone]}`}>
          <dt className="text-xs text-tint/[0.7]">Decision</dt>
          <dd className={`mt-1.5 inline-flex items-start gap-2 ${toneText[tone]}`}>
            <span aria-hidden="true" className={`mt-[0.6rem] size-1.5 shrink-0 rounded-full ${toneDot[tone]}`} />
            {decision}
          </dd>
        </div>
      </dl>
    </article>
  );
}

function Connector() {
  return (
    <div aria-hidden="true" className="flex items-center justify-center max-md:h-8 md:flex-col md:px-1">
      <span className="h-full w-px bg-white/[0.12] max-md:hidden md:flex-1" />
      <span className="grid size-9 shrink-0 place-items-center rounded-full border border-border bg-[#141518] text-tint/60">
        <svg viewBox="0 0 16 16" className="size-4 max-md:rotate-90" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 8h10M9 4l4 4-4 4" />
        </svg>
      </span>
      <span className="h-full w-px bg-white/[0.12] max-md:hidden md:flex-1" />
    </div>
  );
}

export function Replay() {
  return (
    <Section id="replay">
      <SectionHeading id="replay" className="max-w-[24ch]">
        Same decision, one change, a different outcome.
      </SectionHeading>
      <p className={`${ui.lead} mt-5 max-w-[58ch]`}>
        RogueLens keeps the inputs of a bad decision and runs it again on the previous prompt, with no live tools attached. If the
        outcome flips, the change is the likely cause.
      </p>

      <div className={`${ui.contentGap} grid items-stretch gap-0 md:grid-cols-[1fr_auto_1fr] md:gap-5`}>
        <RunPanel {...runs[0]} />
        <Connector />
        <RunPanel {...runs[1]} />
      </div>

      <div className="mt-10 grid gap-8 md:grid-cols-2 md:gap-16">
        <p className={ui.bodyStrong}>
          If the decision changes when only the prompt changes, that is stronger evidence than matching timestamps. In
          the demo incident, v1 denied the refund in 3 of 3 trials and v2 approved it in 3 of 3.
        </p>
        <p className={`${ui.body} border-l border-border pl-6`}>
          Replay gives controlled evidence with a confidence level, not absolute proof. When an input is missing, the
          report says so.
        </p>
      </div>
    </Section>
  );
}
