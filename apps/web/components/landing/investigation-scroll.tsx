"use client";

import { useEffect, useRef, useState } from "react";
import { Container } from "./container";
import { ui } from "./ui";

type TraceTone = "info" | "ok" | "bad" | "warn" | "cause";

const freezeScope = "refund-agent: refund tool";

const stages = [
  { title: "Detect", body: "An unusual pattern of refund activity is detected." },
  { title: "Investigate", body: "Trace the agent's actions and gather the relevant evidence." },
  { title: "Find the cause", body: "A recent prompt configuration change explains the behavior." },
  { title: "Contain", body: "Review and approve a narrowly scoped containment action." },
  { title: "Resolve", body: "Review the impact, restore a known-good configuration, and verify the fix." },
];

const traceLines: { tag: string; time: string; text: string; tone: TraceTone; stage: number }[] = [
  { tag: "ALERT", time: "08:14:02", text: "Refund rate exceeds expected threshold", tone: "warn", stage: 0 },
  { tag: "TRACE", time: "08:14:08", text: "refund-agent issued 37 refunds", tone: "info", stage: 1 },
  { tag: "CHECK", time: "08:14:13", text: "Requests linked to prompt cfg_v2", tone: "info", stage: 1 },
  { tag: "CAUSE", time: "08:14:19", text: "cfg_v2 removed the eligibility check", tone: "cause", stage: 2 },
  { tag: "SCOPE", time: "08:14:24", text: "Containment limited to the refund tool", tone: "info", stage: 3 },
  { tag: "REVIEW", time: "08:14:30", text: "Human approval required before action", tone: "warn", stage: 3 },
  { tag: "VERIFY", time: "08:16:05", text: "Known-good config cfg_v1 identified", tone: "ok", stage: 4 },
];

const toneClass: Record<TraceTone, string> = {
  info: "text-muted",
  ok: "text-success",
  bad: "text-danger",
  warn: "text-warning",
  cause: "text-foreground",
};

type Choice = "approved" | "rejected" | null;

// Scroll-driven: the section is tall, the view inside is sticky, and scroll progress picks the stage.
export function InvestigationScroll() {
  const sectionRef = useRef<HTMLElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState(stages.length - 1);
  const [choice, setChoice] = useState<Choice>(null);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, -r.top / (r.height - window.innerHeight)));
      barRef.current?.style.setProperty("--p", String(p));
      setStage(Math.min(stages.length - 1, Math.floor(p * stages.length)));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <section ref={sectionRef} id="investigation" aria-labelledby="investigation-title" className="relative h-[420svh] scroll-mt-14 border-t border-border">
      <div className="sticky top-14 flex h-[calc(100dvh-3.5rem)] flex-col justify-center gap-6 overflow-hidden py-8 md:gap-8 md:py-10">
        <Container>
          <div className="flex items-end justify-between gap-4">
            <h2 id="investigation-title" className={ui.h2}>
              One investigation, start to finish.
            </h2>
          </div>

          <div ref={barRef} className="relative mt-6 h-px bg-border [--p:0]">
            <div className="absolute inset-0 origin-left bg-accent" style={{ transform: "scaleX(var(--p))" }} />
          </div>

          <ol className="mt-5 grid grid-cols-5 gap-6 max-md:hidden">
            {stages.map((s: { title: string; body: string }, i: number) => (
              <li
                key={s.title}
                aria-current={i === stage ? "step" : undefined}
                className={`transition-colors duration-200 ${i === stage ? "text-foreground" : i < stage ? "text-muted" : "text-subtle"}`}
              >
                <span className="font-mono text-xs tabular-nums">{i + 1}/5</span>
                <p className="mt-1 font-medium tracking-tight">{s.title}</p>
              </li>
            ))}
          </ol>

          <div className="mt-5 md:hidden">
            <span className="font-mono text-xs text-subtle tabular-nums">{stage + 1}/5</span>
            <p className="mt-1 font-medium">{stages[stage].title}</p>
          </div>
          <p className="mt-3 max-w-[60ch] text-pretty text-tint/[0.62] max-md:text-sm">{stages[stage].body}</p>
        </Container>

        <Container>
        <div className={`overflow-hidden font-mono text-[12.5px] leading-6 ${ui.surface}`}>
          <div className={`${ui.panelBar} px-4 py-2.5 text-muted`}>
            <span>
              <span className="text-foreground">inc_0142</span> refund-agent
            </span>
            <span
              className={`transition-colors duration-200 ${
                choice === "approved" ? "text-success" : stage >= 3 ? "text-warning" : "text-muted"
              }`}
            >
              {choice === "approved" ? "contained" : stage >= 3 ? "awaiting approval" : "investigating"}
            </span>
          </div>

          <div className="grid md:grid-cols-[1fr_22rem]">
            <ol className={`space-y-0.5 px-4 py-4 ${stage >= 3 ? "max-md:hidden" : ""}`}>
              {traceLines.map((line: { tag: string; time: string; text: string; tone: TraceTone; stage: number }, i) => (
                <li
                  key={line.tag + i}
                  className={`grid grid-cols-[4.5rem_5.5rem_1fr] gap-x-3 transition duration-200 ease-out-expo max-sm:grid-cols-[5.5rem_1fr] ${
                    line.stage > stage
                      ? "translate-y-1 opacity-0"
                      : line.stage < stage && stage < 3
                        ? "opacity-60"
                        : "opacity-100"
                  } ${line.stage === stage ? "" : "max-md:hidden"}`}
                >
                  <span className="text-subtle tabular-nums max-sm:hidden">{line.time}</span>
                  <span className={line.tone === "cause" ? "text-accent" : "text-subtle"}>{line.tag}</span>
                  <span className={toneClass[line.tone]}>{line.text}</span>
                </li>
              ))}
            </ol>

            <div className="border-border p-4 max-md:border-t md:border-l">
              {stage < 3 && (
                <p className="text-subtle">
                  {stage === 2 ? "Cause found. Preparing a containment request." : "Gathering evidence. No action taken."}
                </p>
              )}

              {stage === 3 &&
                (choice === null ? (
                  <div>
                    <p className="font-sans text-sm text-foreground">Freeze refund-agent&apos;s refund tool?</p>
                    <p className="mt-1 break-all text-subtle">{freezeScope}</p>
                    <div className="mt-4 flex gap-2 font-sans text-sm">
                      <button
                        type="button"
                        onClick={() => setChoice("approved")}
                        className="rounded-md bg-foreground px-3 py-1.5 font-medium text-background transition-colors hover:bg-white/85"
                      >
                        Approve freeze
                      </button>
                      <button
                        type="button"
                        onClick={() => setChoice("rejected")}
                        className="rounded-md border border-border px-3 py-1.5 text-muted transition-colors hover:border-subtle hover:text-foreground"
                      >
                        Reject
                      </button>
                    </div>
                    <p className="mt-4 text-subtle">Demo with synthetic data. Nothing is changed.</p>
                  </div>
                ) : (
                  <div role="status">
                    <p className={choice === "approved" ? "text-success" : "text-muted"}>
                      {choice === "approved"
                        ? "Frozen. refund-agent can't issue refunds until a fix is approved."
                        : "Rejected. refund-agent keeps its permissions."}
                    </p>
                    <button
                      type="button"
                      onClick={() => setChoice(null)}
                      className="mt-3 text-subtle underline-offset-4 hover:text-foreground hover:underline"
                    >
                      Undo choice
                    </button>
                  </div>
                ))}

              {stage === 4 && (
                <dl className="grid grid-cols-[5.5rem_1fr] gap-y-2">
                  <dt className="text-subtle">cause</dt>
                  <dd>
                    prompt <span className="text-accent">cfg_v2</span>, 08:11
                  </dd>
                  <dt className="text-subtle">impact</dt>
                  <dd className="tabular-nums">
                    <span className="text-danger">37</span> wrong of 212
                  </dd>
                  <dt className="text-subtle">at risk</dt>
                  <dd className="tabular-nums">$9,860</dd>
                  <dt className="text-subtle">done</dt>
                  <dd>
                    {choice === "approved" ? "refund tool frozen" : choice === "rejected" ? "freeze rejected" : "freeze pending"}
                  </dd>
                  <dt className="text-subtle">fix</dt>
                  <dd>roll back to cfg_v1, needs approval</dd>
                </dl>
              )}
            </div>
          </div>
        </div>
        </Container>
      </div>
    </section>
  );
}
