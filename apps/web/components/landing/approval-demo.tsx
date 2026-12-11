"use client";

import { useState } from "react";
import { Container } from "./container";
import { Spotlight } from "./spotlight";
import { styles } from "./styles";

const outcomes = {
  approved: { tone: "text-success", text: "Frozen. The next refund will be refused, but the agent can still read orders and hand cases to a person." },
  rejected: { tone: "text-muted", text: "Rejected. Nothing changes, and the decision is written to the audit log." },
};

export function ApprovalDemo() {
  const [choice, setChoice] = useState<keyof typeof outcomes | null>(null);

  return (
    <section aria-labelledby="approval-title" className="flex min-h-[calc(100svh-3.5rem)] items-center py-16">
      <Container className="rise flex flex-col items-center text-center">
        <h2 id="approval-title" className="text-balance text-4xl font-semibold tracking-[-0.035em] sm:text-5xl lg:text-6xl">
          You approve every change
        </h2>
        <p className="mt-5 max-w-[46ch] text-pretty text-lg leading-8 text-muted">
          RogueLens investigates without asking. Freezing a tool, unfreezing it and rolling back a change all wait for
          you. Try it below.
        </p>

        <Spotlight className="panel mt-12 w-full max-w-xl text-left">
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
                <button type="button" autoFocus onClick={() => setChoice(null)} className={styles.link}>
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
        </Spotlight>
      </Container>
    </section>
  );
}
