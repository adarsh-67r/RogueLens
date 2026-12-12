"use client";

import { useState } from "react";
import { Container } from "./container";
import { SectionHead } from "./section-head";

// The real contract of POST /api/v1/guard/check (apps/api/src/routes/telemetry.ts, packages/db/src/guard.ts),
// as the procurement sample agent (scripts/sample-agent.mjs) calls it.
const answers = {
  before: `{
  "allow": true,
  "controlVersion": 1
}`,
  after: `{
  "allow": false,
  "result": {
    "status": "DENIED",
    "code": "TOOL_BLOCKED",
    "message": "create_purchase_order is quarantined for this agent.",
    "evidenceRefs": ["quarantine:procurement-agent:create_purchase_order", "quarantine_version:2"]
  }
}`,
};

const facts = [
  ["Ask before acting", "One call before each risky tool. A missing or unreadable state answers no."],
  ["Report what happened", "POST /api/v1/telemetry/events feeds the same detector and incidents."],
  ["One key per agent", "Only its hash is stored."],
];

export function GuardApi() {
  const [state, setState] = useState<keyof typeof answers>("before");
  return (
    <section id="api" aria-labelledby="api-title" className="flex min-h-[calc(100svh-3.5rem)] scroll-mt-14 items-center py-32">
      <Container className="grid max-w-[1280px] grid-cols-1 items-center gap-20 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div>
          <SectionHead id="api-title" index="03" label="API" title="Guard any agent over HTTP." detail="It does not have to run inside RogueLens." />
          <dl className="mt-10 flex flex-col gap-5">
            {facts.map(([k, v]) => (
              <div key={k} className="border-l border-white/[0.1] pl-4">
                <dt className="font-medium text-foreground">{k}</dt>
                <dd className="mt-1 text-pretty text-[0.9375rem] leading-6 text-muted">{v}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="frame frame-in min-w-0">
          <span aria-hidden="true" className="corners" />
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-2 text-xs text-muted">
            <span>procurement-agent</span>
            <div role="group" aria-label="Freeze state" className="flex rounded border border-white/[0.08] p-0.5">
              {(["before", "after"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={state === s}
                  onClick={() => setState(s)}
                  className={`min-h-9 rounded-md px-3 text-xs transition-colors ${state === s ? "bg-white/[0.08] text-foreground" : "text-muted hover:text-foreground"}`}
                >
                  {s === "before" ? "Before the freeze" : "After the freeze"}
                </button>
              ))}
            </div>
          </div>
          <pre className="overflow-x-auto border-b border-white/[0.06] px-5 py-4 font-mono text-[12.5px] leading-6 text-muted">
            <span className="text-subtle">$ </span>curl -X POST $ROGUELENS/api/v1/guard/check \{"\n"}
            {"    "}-H <span className="text-foreground">&quot;authorization: Bearer $AGENT_KEY&quot;</span> \{"\n"}
            {"    "}-d <span className="text-foreground">&apos;{`{"tool":"create_purchase_order"}`}&apos;</span>
          </pre>
          <div className="flex items-center gap-2 px-5 pt-4 text-xs">
            <span className={`size-1.5 rounded-full ${state === "before" ? "bg-success" : "bg-danger"}`} />
            <span className={state === "before" ? "text-success" : "text-danger"}>{state === "before" ? "200 · allowed" : "200 · denied"}</span>
          </div>
          <pre key={state} aria-live="polite" className="row-in h-[15.5rem] overflow-x-auto px-5 pb-5 pt-2 font-mono text-[12.5px] leading-6 text-foreground">
            {answers[state]}
          </pre>
        </div>
      </Container>
    </section>
  );
}
