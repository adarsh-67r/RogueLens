"use client";

import { useState } from "react";
import { Container } from "./container";
import { styles } from "./styles";

const outcomes = {
  approved: { tone: "text-success", text: "Frozen. The next refund is refused. The agent can still read orders and hand cases to a person." },
  rejected: { tone: "text-muted", text: "Rejected. Nothing changes, and the decision is written to the audit log." },
};

export function ApprovalDemo() {
  const [choice, setChoice] = useState<keyof typeof outcomes | null>(null);

  return (
    <section aria-labelledby="approval-title" className="pb-28 md:pb-36">
      <Container className="flex flex-col items-center text-center">
        <h2 id="approval-title" className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
          It never acts on its own
        </h2>
        <p className="mt-5 max-w-[48ch] text-pretty leading-7 text-muted">
          RogueLens investigates without asking. Freezing a tool, unfreezing it and rolling back a change all wait for
          you. Try it.
        </p>

        <div className="mt-10 w-full max-w-xl overflow-hidden rounded-xl border border-border bg-background text-left">
          <div className="px-6 py-5">
            <p className="font-medium text-foreground">Freeze issue_refund for refund-agent?</p>
            <p className="mt-2 text-[0.9375rem] leading-7 text-muted">
              v2 refunded GOLD customers without checking the policy.
            </p>
          </div>
          <div aria-live="polite" className="flex min-h-[5.5rem] flex-wrap items-center gap-3 border-t border-border px-6 py-4">
            {choice ? (
              <>
                <p className={`flex-1 basis-60 text-[0.9375rem] leading-7 ${outcomes[choice].tone}`}>{outcomes[choice].text}</p>
                <button type="button" onClick={() => setChoice(null)} className={styles.link}>
                  Start over
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => setChoice("approved")} className={styles.btnPrimary}>
                  Approve freeze
                </button>
                <button type="button" onClick={() => setChoice("rejected")} className={styles.btnSecondary}>
                  Reject
                </button>
              </>
            )}
          </div>
        </div>
      </Container>
    </section>
  );
}
