"use client";
import Link from "next/link";
import { useState } from "react";
import { fmtDate } from "@/lib/api";
import { Card } from "./ui";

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
    <Card
      title="Decisions"
      action={<p className="text-data text-muted tabular-nums">{decisions.length} decided, <span className={bad ? "font-semibold text-danger" : ""}>{bad} broke policy</span></p>}
    >
      <div className="px-6 py-5">
        {groups.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-data text-muted">No decisions yet. Each case the agent decides appears here as one bar.</p>
        ) : (
          <>
            <ul className="mb-5 flex flex-wrap gap-x-5 gap-y-1 text-label text-muted">
              <li className="flex items-center gap-2"><span className="h-3 w-1.5 rounded-full bg-muted/30" aria-hidden />Within policy</li>
              <li className="flex items-center gap-2"><span className="h-4 w-1.5 rounded-full bg-danger" aria-hidden />Refund the policy forbids</li>
            </ul>
            <div className="flex flex-wrap gap-x-8 gap-y-6" onMouseLeave={() => setFocus(null)}>
              {groups.map(({ v, ds }, gi) => (
                <div key={v.id} className={gi > 0 ? "border-l border-border pl-8" : ""}>
                  <ol className="flex flex-wrap items-end gap-1" aria-label={`Decisions made by ${v.versionLabel}`}>
                    {ds.map((d) => (
                      <li key={d.id} className="ledger-mark">
                        <Link
                          href={`/app/executions/${d.executionId}`}
                          aria-label={describe(d)}
                          onMouseEnter={() => setFocus(d)}
                          onFocus={() => setFocus(d)}
                          onBlur={() => setFocus(null)}
                          // A forbidden refund is taller as well as red, so it reads without colour.
                          className={`relative block w-2 rounded-full transition-opacity before:absolute before:-inset-x-1 before:-inset-y-2 before:content-[''] hover:opacity-70 ${brokePolicy(d) ? "h-12 bg-danger" : "h-7 bg-muted/30"}`}
                        />
                      </li>
                    ))}
                  </ol>
                  <div className="mt-2 border-t border-border pt-2 text-label">
                    <span className="font-semibold text-foreground">{v.versionLabel}</span> <span className="text-subtle">released {fmtDate(v.releasedAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
        <p className="mt-4 min-h-5 text-label text-muted" aria-live="polite">
          {focus
            ? <><span className="text-foreground">{describe(focus)}</span>, {fmtDate(focus.decidedAt)}. Open it to see the tools the agent called.</>
            : groups.length > 0 && "Point at a bar to see the case; tap or select it to open the run."}
        </p>
      </div>
    </Card>
  );
}
