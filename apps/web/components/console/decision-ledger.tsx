"use client";
import Link from "next/link";
import { useState } from "react";
import { fmtDate } from "@/lib/api";

export type LedgerDecision = {
  id: string; decidedAt: string; decisionType: string; policyEligibility: string;
  configVersionId: string; executionId: string; taskId: string;
};
type Version = { id: string; versionLabel: string; releasedAt: string };

const WORDS: Record<string, string> = { REFUND_APPROVED: "refund approved", REFUND_DENIED: "refund denied", ESCALATED: "escalated to a human" };
const brokePolicy = (d: LedgerDecision) => d.decisionType === "REFUND_APPROVED" && d.policyEligibility === "INELIGIBLE";
const describe = (d: LedgerDecision) => `${d.taskId}, ${WORDS[d.decisionType] ?? d.decisionType}${brokePolicy(d) ? ", broke policy" : ""}`;

/**
 * Every recorded decision as one mark, oldest first, grouped by the prompt version that made it.
 * Grey is a decision within policy; red is a refund the policy forbids. Each mark opens its flight record.
 */
export function DecisionLedger({ decisions, versions }: { decisions: LedgerDecision[]; versions: Version[] }) {
  const [focus, setFocus] = useState<LedgerDecision | null>(null);
  const bad = decisions.filter(brokePolicy).length;
  const groups = versions.map((v) => ({ v, ds: decisions.filter((d) => d.configVersionId === v.id) })).filter((g) => g.ds.length);

  return (
    <section aria-labelledby="ledger-title">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="ledger-title" className="text-title font-medium">Decisions</h2>
        <p className="text-data text-muted tabular-nums">
          {decisions.length} decided, <span className={bad ? "text-danger" : ""}>{bad} broke policy</span>
        </p>
      </div>

      {groups.length === 0 ? (
        <p className="rounded-md border border-dashed border-border px-4 py-6 text-data text-subtle">No decisions yet. Each case the agent decides appears here as one mark.</p>
      ) : (
        <div className="flex flex-wrap gap-x-8 gap-y-6" onMouseLeave={() => setFocus(null)}>
          {groups.map(({ v, ds }, gi) => (
            <div key={v.id} className={gi > 0 ? "border-l border-border pl-8" : ""}>
              <div className="mb-2 flex items-baseline gap-3 text-label">
                <span className="font-medium text-foreground">{v.versionLabel}</span>
                <span className="text-subtle">released {fmtDate(v.releasedAt)}</span>
              </div>
              <ol className="flex flex-wrap gap-[3px]" aria-label={`Decisions made by ${v.versionLabel}`}>
                {ds.map((d) => (
                  <li key={d.id} className="ledger-mark">
                    <Link
                      href={`/app/executions/${d.executionId}`}
                      aria-label={describe(d)}
                      onMouseEnter={() => setFocus(d)}
                      onFocus={() => setFocus(d)}
                      onBlur={() => setFocus(null)}
                      className={`block h-8 w-[7px] rounded-[2px] transition-opacity hover:opacity-70 ${brokePolicy(d) ? "bg-danger" : "bg-muted/35"}`}
                    />
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}

      <p className="mt-3 min-h-5 text-label text-subtle" aria-live="polite">
        {focus
          ? <><span className="text-foreground">{describe(focus)}</span>, {fmtDate(focus.decidedAt)}. Open it to see the tools the agent called.</>
          : groups.length > 0 && <>Grey marks are decisions within policy; red marks are refunds the policy forbids. Point at one to see the case.</>}
      </p>
    </section>
  );
}
