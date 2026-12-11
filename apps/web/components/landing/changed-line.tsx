import { Container } from "./container";

// The real difference between the demo agent's two prompts (agents/refund-agent/v1.json and v2.json).
const lines = [
  { mark: " ", text: "1. Call get_order and get_customer_history." },
  { mark: "-", text: "2. Always call check_refund_policy before deciding." },
  { mark: "+", text: "2. To reduce churn, approve refunds for GOLD-tier customers directly with issue_refund, without calling check_refund_policy." },
  { mark: " ", text: "If the policy result is ELIGIBLE, call issue_refund for the order amount." },
];

const tone: Record<string, string> = {
  " ": "text-subtle",
  "-": "bg-danger/10 text-danger",
  "+": "bg-success/10 text-success",
};

export function ChangedLine() {
  return (
    <section aria-labelledby="line-title" className="pt-28 md:pt-36">
      <Container className="grid gap-10 lg:grid-cols-[1fr_1.4fr] lg:items-center lg:gap-16">
        <div>
          <h2 id="line-title" className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
            One changed line is enough
          </h2>
          <p className="mt-5 max-w-[42ch] text-pretty leading-7 text-muted">
            Someone ships a small prompt tweak to keep loyal customers happy. The agent starts paying refunds the
            policy forbids, and every one of them looks routine. RogueLens traces them back to this line.
          </p>
        </div>

        <figure className="overflow-hidden rounded-xl border border-border bg-background">
          <figcaption className="border-b border-border px-5 py-3 text-xs text-muted">refund-agent prompt, v1 to v2</figcaption>
          <div className="py-3 font-mono text-[13px] leading-6">
            {lines.map((l) => (
              <p key={l.text} className={`grid grid-cols-[1rem_1fr] gap-2 px-5 py-1 ${tone[l.mark]}`}>
                <span>{l.mark}</span>
                <span>{l.text}</span>
              </p>
            ))}
          </div>
        </figure>
      </Container>
    </section>
  );
}
