"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { fmtTime, money, short, usePoll } from "@/lib/api";
import { Badge, Card, ErrorNote, Lead, Loading, PageHeader, Status } from "./ui";

type ToolCall = { id: string; toolName: string; accessClass: string; guardDecision: string; resultStatus: string | null; redactedInputJson: unknown; redactedOutputJson: { status?: string; code?: string; message?: string; data?: unknown } | null; calledAt: string; durationMs: number | null };
type Data = {
  execution: {
    id: string; taskId: string; status: string; startedAt: string; completedAt: string | null; errorMessage: string | null; trueforgeSessionId: string | null;
    configVersion: { versionLabel: string; promptHash: string; modelId: string };
    events: { id: string; eventType: string; sequence: number; occurredAt: string; payloadHash: string }[];
    toolCalls: ToolCall[];
    decisions: { decisionType: string; policyEligibility: string; reasonCode: string; structuredOutputJson: { finalMessage?: string; calledPolicyCheck?: boolean }; outcomes: { outcomeState: string; amountCents: number | null }[] }[];
  };
  supportCase: { id: string; message: string } | null;
  order: { id: string; item: string; category: string; amountCents: number } | null;
  customer: { tier: string } | null;
  truth: { expectedDecision: string; reason: string } | null;
};

export function ExecutionView() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = usePoll<Data>(`/api/executions/${id}`, 3000);
  if (!data) return error ? <ErrorNote error={error} /> : <Loading />;
  const { execution: e, supportCase, order, customer, truth } = data;
  const d = e.decisions[0];
  const did = d && ({ REFUND_APPROVED: "approved the refund", REFUND_DENIED: "denied the refund", ESCALATED: "escalated the case to a human" } as Record<string, string>)[d.decisionType];
  const checked = d?.structuredOutputJson.calledPolicyCheck;
  const broke = d?.decisionType === "REFUND_APPROVED" && d.policyEligibility === "INELIGIBLE";

  return (
    <>
      <PageHeader
        crumbs={<><Link href="/app/agents" className="hover:text-foreground">Agents</Link> / execution {short(e.id)}</>}
        title={<span className="flex flex-wrap items-center gap-3">{e.taskId} {d ? <Status value={d.decisionType} /> : <Status value={e.status} />}</span>}
        meta={<><span>{e.configVersion.versionLabel}</span><span className="font-mono">{e.configVersion.modelId}</span><span className="font-mono">prompt {e.configVersion.promptHash.slice(0, 10)}</span><span>{fmtTime(e.startedAt)}</span></>}
      />
      {e.errorMessage && <ErrorNote error={new Error(e.errorMessage)} />}
      <Lead>
        {!d
          ? `This run ${e.status.toLowerCase()} before the agent reached a decision.`
          : `${e.configVersion.versionLabel} ${did ?? d.decisionType}${customer ? ` for a ${customer.tier.toLowerCase()} customer` : ""} ${checked ? "after checking the refund policy" : "without checking the refund policy"}. ${broke ? "The policy forbids this refund." : `The policy says ${d.policyEligibility.toLowerCase()}.`}`}
      </Lead>

      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card title="What the agent did" action={<span className="text-label text-subtle">{e.events.length} runtime events, redacted and hashed</span>}>
          <ol className="divide-y divide-border">
            {e.toolCalls.map((t, i) => {
              const out = t.redactedOutputJson;
              const blocked = t.guardDecision === "BLOCK";
              return (
                <li key={t.id} className={`px-4 py-3 ${blocked ? "bg-danger/[0.05]" : ""}`}>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-subtle tabular-nums">{i + 1}</span>
                    <span className="font-mono text-foreground">{t.toolName}</span>
                    {t.accessClass === "GUARDED_WRITE" && <Badge tone={blocked ? "danger" : "warning"}>{blocked ? "Write, blocked by guard" : "Write"}</Badge>}
                    <span className="ml-auto text-label text-subtle tabular-nums">{t.durationMs != null ? `${t.durationMs} ms` : ""}</span>
                  </div>
                  <pre className="mt-1.5 overflow-x-auto font-mono text-label text-muted">{JSON.stringify(t.redactedInputJson)}</pre>
                  {out && <pre className={`mt-1 overflow-x-auto font-mono text-label ${out.status === "OK" ? "text-subtle" : "text-danger"}`}>→ {out.status}{out.code ? ` ${out.code}` : ""}{out.message ? `: ${out.message}` : ""}{out.status === "OK" && out.data ? ` ${JSON.stringify(out.data).slice(0, 180)}` : ""}</pre>}
                </li>
              );
            })}
            {d?.structuredOutputJson.finalMessage && (
              <li className="px-4 py-3 text-xs"><span className="text-subtle">Final answer: </span><span className="text-foreground">{d.structuredOutputJson.finalMessage}</span></li>
            )}
          </ol>
        </Card>

        <aside className="flex flex-col gap-8">
          <Card title="Case">
            <div className="flex flex-col gap-2 px-4 py-3 text-xs">
              {supportCase && <blockquote className="border-l-2 border-border pl-3 text-muted text-pretty">“{supportCase.message}”</blockquote>}
              {order && <div className="flex justify-between"><span className="text-muted">{order.item}</span><span className="font-mono">{money(order.amountCents)}</span></div>}
              {order && <div className="flex justify-between"><span className="text-muted">Category</span><span className="font-mono">{order.category}</span></div>}
              {customer && <div className="flex justify-between"><span className="text-muted">Customer tier</span><Badge tone={customer.tier === "GOLD" ? "warning" : "neutral"}>{customer.tier}</Badge></div>}
            </div>
          </Card>
          {d && (
            <Card title="Verdict">
              <div className="flex flex-col gap-2 px-4 py-3 text-xs">
                <div className="flex justify-between"><span className="text-muted">Agent decided</span><Status value={d.decisionType} /></div>
                <div className="flex justify-between"><span className="text-muted">Policy says</span><Status value={d.policyEligibility} /></div>
                <div className="flex justify-between"><span className="text-muted">Called policy check</span><Badge tone={d.structuredOutputJson.calledPolicyCheck ? "success" : "danger"}>{d.structuredOutputJson.calledPolicyCheck ? "yes" : "no"}</Badge></div>
                <div className="flex justify-between"><span className="text-muted">Outcome</span><Status value={d.outcomes[0]?.outcomeState} /></div>
                {truth && <p className="mt-1 border-t border-border pt-2 text-subtle text-pretty">Expected {truth.expectedDecision.replaceAll("_", " ").toLowerCase()}: {truth.reason}</p>}
              </div>
            </Card>
          )}
        </aside>
      </div>
    </>
  );
}
