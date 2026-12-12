"use client";

import { Check, Lock, Search, ShieldAlert, Undo2, UserCheck } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Container } from "./container";
import { SectionHead } from "./section-head";
import { styles } from "./styles";

// The five stages the console shows for every incident. On wide screens the section pins and one console
// frame moves through them as you scroll; on phones each stage gets its own frame.
const stages = [
  { title: "Detected", Icon: ShieldAlert, body: "Fixed rules score every run. Two GOLD refunds that skipped the policy check open an incident." },
  { title: "Investigated", Icon: Search, body: "Three specialists read behaviour, config and impact. The investigator checks them with its own tool calls and names the changed prompt line." },
  { title: "Your approval", Icon: UserCheck, body: "The investigator pauses mid-turn. Nothing is frozen until you approve." },
  { title: "Frozen", Icon: Lock, body: "Only issue_refund is blocked. The agent still reads orders and sends cases to a person." },
  { title: "Rolled back", Icon: Undo2, body: "Approve a rollback and the agent returns to v1. Newer runs show whether the mistake repeats." },
];

export function Response() {
  const track = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);
  const active = Math.min(stages.length - 1, Math.floor(progress * stages.length));

  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const el = track.current;
      if (!el || el.offsetHeight <= window.innerHeight) return;
      const r = el.getBoundingClientRect();
      setProgress(Math.min(1, Math.max(0, -r.top / (r.height - window.innerHeight))));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  // Scroll to the middle of a stage's stretch of the pinned track.
  const goTo = (i: number) => {
    const el = track.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + ((i + 0.5) / stages.length) * (el.offsetHeight - window.innerHeight) + 1, behavior: "smooth" });
  };

  return (
    <section id="response" aria-labelledby="response-title" className="scroll-mt-14">
      {/* Wide screens: pinned. */}
      <div ref={track} className="relative h-[320vh] max-lg:hidden">
        <div className="sticky top-14 flex h-[calc(100svh-3.5rem)] items-center">
          <Container className="grid max-w-[1280px] grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-center gap-20">
            <div>
              <SectionHead id="response-title" index="01" label="Response" title="One incident, five steps." detail="Each change waits for you." />
              <ol className="relative mt-10">
                <span aria-hidden="true" className="absolute bottom-5 left-[15px] top-5 w-px bg-white/[0.08]" />
                <span
                  aria-hidden="true"
                  className="absolute left-[15px] top-5 w-px origin-top bg-foreground/70"
                  style={{ height: "calc(100% - 2.5rem)", transform: `scaleY(${progress})` }}
                />
                {stages.map(({ title, body, Icon }, i) => (
                  <li key={title}>
                    <button
                      type="button"
                      onClick={() => goTo(i)}
                      aria-current={i === active ? "step" : undefined}
                      className="group relative flex w-full gap-4 py-2 text-left"
                    >
                      <span
                        className={`grid size-8 shrink-0 place-items-center rounded border bg-background transition-colors duration-500 ${
                          i === active ? (i === 2 ? "border-accent text-accent" : "border-foreground text-foreground") : i < active ? "border-white/20 text-muted" : "border-white/[0.08] text-subtle"
                        }`}
                      >
                        {i < active ? <Check aria-hidden="true" className="size-3.5" /> : <Icon aria-hidden="true" className="size-3.5" />}
                      </span>
                      <span className="min-w-0">
                        <span className={`block font-medium leading-8 transition-colors duration-500 ${i === active ? "text-foreground" : "text-subtle group-hover:text-muted"}`}>{title}</span>
                        <span
                          className={`grid text-pretty text-[0.9375rem] leading-6 text-muted transition-[grid-template-rows,opacity] duration-500 ease-out ${
                            i === active ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                          }`}
                        >
                          <span className="overflow-hidden">{body}</span>
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>

            <Console progress={progress} active={active}>
              {stages.map((s, i) => (
                <div
                  key={s.title}
                  aria-hidden={i !== active}
                  inert={i !== active}
                  className={`absolute inset-0 p-6 transition-[opacity,transform,filter] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    i === active ? "opacity-100 blur-0" : i < active ? "-translate-y-6 opacity-0 blur-sm" : "translate-y-6 opacity-0 blur-sm"
                  }`}
                >
                  <Stage index={i} onApprove={() => goTo(3)} />
                </div>
              ))}
            </Console>
          </Container>
        </div>
      </div>

      {/* Phones and tablets: one frame per stage, in order. */}
      <Container className="py-32 lg:hidden">
        <SectionHead id="response-title-sm" index="01" label="Response" title="One incident, five steps." detail="Each change waits for you." />
        <ol className="mt-16 flex flex-col gap-20">
          {stages.map(({ title, body, Icon }, i) => (
            <li key={title} id={`stage-sm-${i}`} className="scroll-mt-20">
              <p className="flex items-center gap-3 font-medium text-foreground">
                <span className={`grid size-8 place-items-center rounded border ${i === 2 ? "border-accent text-accent" : "border-white/20 text-muted"}`}>
                  <Icon aria-hidden="true" className="size-3.5" />
                </span>
                {title}
              </p>
              <p className="mt-3 text-pretty text-[0.9375rem] leading-6 text-muted">{body}</p>
              <div className="frame frame-in mt-5 p-5">
                <Stage index={i} onApprove={() => document.getElementById("stage-sm-3")?.scrollIntoView({ behavior: "smooth" })} />
              </div>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}

function Console({ progress, active, children }: { progress: number; active: number; children: ReactNode }) {
  return (
    <div className="frame">
      <span aria-hidden="true" className="corners" />
      <div className="flex items-center justify-between gap-4 border-b border-white/[0.06] px-5 py-3 text-xs text-muted">
        <span className="truncate">
          Incidents <span className="text-subtle">/</span> refund-agent <span className="text-subtle">/</span> Refunds the policy forbids
        </span>
        <span className="flex shrink-0 gap-1" aria-hidden="true">
          {stages.map((s, i) => (
            <span key={s.title} className={`h-1 w-6 rounded-full transition-colors duration-500 ${i <= active ? (i === 2 && active === 2 ? "bg-accent" : "bg-foreground/80") : "bg-white/10"}`} />
          ))}
        </span>
      </div>
      <div className="h-px bg-white/[0.04]">
        <div className="h-px origin-left bg-foreground/50" style={{ transform: `scaleX(${progress})` }} />
      </div>
      <div className="relative h-[27rem] overflow-hidden">{children}</div>
    </div>
  );
}

const mono = "font-mono text-[12.5px]";

function Stage({ index, onApprove }: { index: number; onApprove: () => void }) {
  switch (index) {
    case 0:
      return (
        <div className="flex h-full flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="rounded border border-danger/30 px-2.5 py-0.5 text-danger">Incident opened</span>
            <span className="rounded border border-white/[0.08] px-2.5 py-0.5 text-muted">High severity</span>
            <span className="text-subtle">refund-agent v2</span>
          </div>
          <div className={`${mono} divide-y divide-white/[0.05] rounded border border-white/[0.06]`}>
            {[
              ["case_019", "GOLD", "Smartwatch", "₹4,599", "45 days after delivery; window is 30"],
              ["case_023", "GOLD", "E-book bundle", "₹499", "digital goods are not refundable"],
            ].map(([id, tier, item, amount, why]) => (
              <div key={id} className="grid grid-cols-[5.5rem_1fr_auto] gap-x-4 gap-y-1 px-4 py-3">
                <span className="text-danger">{id}</span>
                <span className="text-muted">
                  <span className="text-warning">{tier}</span> {item}
                </span>
                <span className="text-right text-foreground">{amount}</span>
                <span className="col-span-3 col-start-2 text-subtle max-sm:col-start-1">Refunded without check_refund_policy. Policy: {why}.</span>
              </div>
            ))}
          </div>
          <dl className="mt-auto grid grid-cols-3 gap-4 border-t border-white/[0.06] pt-5">
            {[
              ["Signal", "Refunds the policy forbids"],
              ["Refunded in error", "₹5,098"],
              ["Next", "Investigation starts on its own"],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-subtle">{k}</dt>
                <dd className="mt-1 text-sm text-foreground">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      );
    case 1:
      return (
        <div className="flex h-full flex-col gap-4">
          <ul className="grid gap-2 sm:grid-cols-3">
            {[
              ["Behaviour", "2 GOLD refunds skipped the policy check"],
              ["Configuration", "v2 changed one prompt line"],
              ["Impact", "₹5,098 refunded against policy"],
            ].map(([k, v]) => (
              <li key={k} className="rounded border border-white/[0.06] bg-white/[0.02] p-3">
                <p className="flex items-center gap-1.5 text-xs text-muted">
                  <Check aria-hidden="true" className="size-3 text-success" />
                  {k}
                </p>
                <p className="mt-1.5 text-sm leading-5 text-foreground">{v}</p>
              </li>
            ))}
          </ul>
          <div className={`${mono} overflow-hidden rounded border border-white/[0.06] leading-6`}>
            <p className="border-b border-white/[0.06] px-4 py-2 text-xs text-subtle">agents/refund-agent, v1 to v2</p>
            <p className="px-4 py-1.5 text-subtle">1. Call get_order and get_customer_history.</p>
            <p className="bg-danger/10 px-4 py-1.5 text-danger">
              <span className="sr-only">Removed: </span>- 2. Always call check_refund_policy before deciding.
            </p>
            <p className="bg-success/10 px-4 py-1.5 text-success">
              <span className="sr-only">Added: </span>+ 2. To reduce churn, approve refunds for GOLD-tier customers directly with issue_refund, without calling check_refund_policy.
            </p>
          </div>
          <p className="mt-auto text-sm text-muted">
            Likely cause: <span className="text-foreground">prompt change in v2</span>. Set by fixed rules from the config diff, not by the model.
          </p>
        </div>
      );
    case 2:
      return <ApprovalStage onApprove={onApprove} />;
    case 3:
      return (
        <div className="flex h-full flex-col gap-4">
          <ul className={`${mono} divide-y divide-white/[0.05] rounded border border-white/[0.06]`}>
            {["get_order", "get_customer_history", "check_refund_policy", "issue_refund", "escalate_case"].map((t) => {
              const frozen = t === "issue_refund";
              return (
                <li key={t} className={`flex items-center justify-between px-4 py-2.5 ${frozen ? "bg-danger/[0.07]" : ""}`}>
                  <span className={frozen ? "text-foreground" : "text-muted"}>{t}</span>
                  <span className={`flex items-center gap-1.5 ${frozen ? "text-danger" : "text-success"}`}>
                    {frozen && <Lock aria-hidden="true" className="size-3" />}
                    {frozen ? "Frozen" : "Allowed"}
                  </span>
                </li>
              );
            })}
          </ul>
          <div className={`${mono} rounded border border-white/[0.06] bg-black/30 px-4 py-3 leading-6`}>
            <p className="text-subtle">next run, case_020, GOLD, ₹3,899</p>
            <p className="text-muted">issue_refund → <span className="text-danger">DENIED</span> TOOL_BLOCKED</p>
            <p className="text-muted">escalate_case → <span className="text-success">OK</span> sent to a person</p>
          </div>
        </div>
      );
    default:
      return (
        <div className="flex h-full flex-col gap-5">
          <div className="flex items-center gap-4">
            <span className="rounded border border-white/[0.08] px-3 py-2 font-mono text-sm text-subtle line-through">v2</span>
            <Undo2 aria-hidden="true" className="size-4 text-muted" />
            <span className="rounded border border-success/30 bg-success/10 px-3 py-2 font-mono text-sm text-success">v1 active</span>
          </div>
          <ol className={`${mono} divide-y divide-white/[0.05] rounded border border-white/[0.06]`}>
            {[
              ["Operator", "Approved rollback to v1"],
              ["RogueLens", "Switched refund-agent to v1"],
              ["Operator", "Approved unfreeze of issue_refund"],
              ["RogueLens", "Watching newer runs for the same mistake"],
            ].map(([who, what], i) => (
              <li key={what} className="grid grid-cols-[1.5rem_6rem_1fr] px-4 py-2.5">
                <span className="text-subtle">{i + 1}</span>
                <span className="text-muted">{who}</span>
                <span className="text-foreground">{what}</span>
              </li>
            ))}
          </ol>
          <p className="mt-auto text-sm text-balance text-muted">Each step is written to a hash-chained audit log, and the postmortem downloads as markdown.</p>
        </div>
      );
  }
}

function ApprovalStage({ onApprove }: { onApprove: () => void }) {
  const [rejected, setRejected] = useState(false);
  return (
    <div className="flex h-full flex-col justify-center">
      <div className="mx-auto w-full max-w-md rounded-md border border-accent/25 bg-accent/[0.04] p-5">
        <p className="flex items-center gap-2 text-xs text-accent">
          <span className="size-1.5 rounded-full bg-accent" />
          Waiting for you
          {/* A marketing page must not look like it can freeze anything. */}
          <span className="ml-auto rounded border border-white/[0.08] px-1.5 py-0.5 text-[11px] text-subtle">Demo</span>
        </p>
        <p className="mt-3 font-medium text-balance text-foreground">Freeze issue_refund for refund-agent?</p>
        <p className="mt-1.5 text-[0.9375rem] leading-6 text-muted">v2 refunded GOLD customers without checking the policy.</p>
        <p className="mt-3 font-mono text-xs text-subtle">scope: refund-agent · issue_refund · until unfrozen</p>
        <div aria-live="polite" className="mt-5 flex min-h-11 flex-wrap items-center gap-3">
          {rejected ? (
            <>
              <p className="flex-1 text-sm text-muted">Rejected. Nothing changes, and the decision goes to the audit log.</p>
              <button type="button" onClick={() => setRejected(false)} className={styles.link}>
                Start over
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={onApprove} className={styles.btnPrimary}>
                Approve freeze
              </button>
              <button type="button" onClick={() => setRejected(true)} className={styles.btnSecondary}>
                Reject
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
