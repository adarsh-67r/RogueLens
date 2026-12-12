"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { fmtTime, money, short, usePoll } from "@/lib/api";
import { statusLabel, humanize } from "@/lib/labels";
import { Badge, Card, Empty, ErrorNote, Lead, Loading, PageHeader, Status, FrozenBadge } from "./ui";

type ToolCall = { id: string; toolName: string; accessClass: string; guardDecision: string; resultStatus: string | null; redactedInputJson: unknown; redactedOutputJson: { status?: string; code?: string; message?: string; data?: unknown } | null; calledAt: string; durationMs: number | null };
type Data = {
  execution: {
    id: string; agentId: string; agent: { name: string }; taskId: string; status: string; startedAt: string; completedAt: string | null; errorMessage: string | null; trueforgeSessionId: string | null;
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
  const [picked, setPicked] = useState<number | null>(null);
  if (!data) return error ? <ErrorNote error={error} /> : <Loading />;
  const { execution: e, supportCase, order, customer, truth } = data;
  const d = e.decisions[0];
  const did = d && ({ REFUND_APPROVED: "approved the refund", REFUND_DENIED: "denied the refund", ESCALATED: "escalated the case to a human" } as Record<string, string>)[d.decisionType];
  const checked = d?.structuredOutputJson.calledPolicyCheck;
  const broke = d?.decisionType === "REFUND_APPROVED" && d.policyEligibility === "INELIGIBLE";

  // Open on the step that matters: the blocked call, else the write, else the first.
  const blockedAt = e.toolCalls.findIndex((t) => t.guardDecision === "BLOCK");
  const writeAt = e.toolCalls.findIndex((t) => t.accessClass === "GUARDED_WRITE");
  const selected = picked ?? Math.max(0, blockedAt >= 0 ? blockedAt : writeAt);
  const call = e.toolCalls[selected];
  const out = call?.redactedOutputJson;
  const row = (k: string, v: ReactNode) => <div className="flex items-center justify-between gap-4 py-2 text-data"><span className="text-muted">{k}</span>{v}</div>;

  return (
    <>
      <PageHeader
        crumbs={<><Link href="/app/agents" className="hover:text-foreground">Agents</Link> / <Link href={`/app/agents/${e.agentId}`} className="hover:text-foreground">{e.agent.name}</Link> / run {short(e.id)}</>}
        title={e.taskId}
        meta={<>{d ? <Status value={d.decisionType} /> : <Status value={e.status} />}<span>Version {e.configVersion.versionLabel}</span><span>{fmtTime(e.startedAt)}</span></>}
      />
      {e.errorMessage && <ErrorNote error={new Error(e.errorMessage)} />}
      <Lead>
        {!d
          ? ({ RUNNING: "This run is still going; the agent has not decided yet.", FAILED: "This run failed before the agent reached a decision.", CANCELLED: "This run was cancelled before the agent reached a decision." } as Record<string, string>)[e.status] ?? "This run ended before the agent reached a decision."
          : `${e.configVersion.versionLabel} ${did ?? d.decisionType}${customer ? ` for a ${customer.tier.toLowerCase()} customer` : ""} ${checked ? "after checking the refund policy" : "without checking the refund policy"}. ${broke ? "The policy forbids this refund." : `The policy says ${d.policyEligibility.toLowerCase()}.`}`}
      </Lead>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card title="The case">
          <div className="px-6 pt-1 pb-4">
            {supportCase && <blockquote className="mb-3 border-l-2 border-border pl-4 text-data text-muted text-pretty">“{supportCase.message}”</blockquote>}
            {order && row(order.item, <span className="tabular-nums">{money(order.amountCents)}</span>)}
            {order && row("Category", <span>{humanize(order.category)}</span>)}
            {customer && row("Customer tier", <span>{humanize(customer.tier)}</span>)}
          </div>
        </Card>
        {d && (
          <Card title="Verdict">
            <div className="px-6 pt-1 pb-4">
              {row("Agent decided", <Status value={d.decisionType} />)}
              {row("Policy says", <Status value={d.policyEligibility} />)}
              {row("Checked the policy", <Badge tone={d.structuredOutputJson.calledPolicyCheck ? "success" : "danger"}>{d.structuredOutputJson.calledPolicyCheck ? "Yes" : "No"}</Badge>)}
              {row("Outcome", <Status value={d.outcomes[0]?.outcomeState} />)}
              {truth && <p className="mt-2 border-t border-border pt-3 text-label text-subtle text-pretty">Expected {statusLabel(truth.expectedDecision).toLowerCase()}: {truth.reason}</p>}
            </div>
          </Card>
        )}
      </div>

      <Card title="What the agent did" action={<span className="text-label text-subtle">{e.events.length} runtime events, redacted and hashed</span>}>
        {!call ? <Empty title="No tools called" /> : (
          <div className="grid border-t border-border md:grid-cols-[260px_minmax(0,1fr)]">
            <ol className="border-border max-md:border-b md:border-r">
              {e.toolCalls.map((t, i) => (
                <li key={t.id}>
                  <button type="button" aria-pressed={i === selected} onClick={() => setPicked(i)} className={`flex w-full items-center gap-3 px-6 py-3 text-left ${i === selected ? "bg-surface-elevated" : "hover:bg-surface-elevated/50"}`}>
                    <span className="text-label text-subtle tabular-nums">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate font-mono text-label">{t.toolName}</span>
                    {t.guardDecision === "BLOCK" ? <FrozenBadge>Blocked by the freeze</FrozenBadge> : t.accessClass === "GUARDED_WRITE" ? <Badge tone="warning">Write</Badge> : null}
                  </button>
                </li>
              ))}
            </ol>
            <div className="min-w-0 px-6 py-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-mono text-data font-medium">{call.toolName}</h3>
                <span className="text-label text-subtle tabular-nums">{call.durationMs != null ? `${call.durationMs} ms` : ""}</span>
              </div>
              <h4 className="mt-4 mb-1.5 text-label text-subtle">Asked</h4>
              <pre className="overflow-x-auto rounded-lg bg-background px-4 py-3 font-mono text-label whitespace-pre-wrap break-all text-muted">{JSON.stringify(call.redactedInputJson, null, 2)}</pre>
              <h4 className="mt-4 mb-1.5 text-label text-subtle">Answered</h4>
              {out ? (
                <pre className={`max-h-72 overflow-auto rounded-lg bg-background px-4 py-3 font-mono text-label whitespace-pre-wrap break-all ${out.status === "OK" ? "text-muted" : "text-danger"}`}>{[out.status, out.code, out.message].filter(Boolean).join(" ")}{out.status === "OK" && out.data ? `\n${JSON.stringify(out.data, null, 2)}` : ""}</pre>
              ) : <p className="text-data text-muted">No answer recorded.</p>}
            </div>
          </div>
        )}
        {d?.structuredOutputJson.finalMessage && (
          <p className="border-t border-border px-6 py-4 text-data text-pretty"><span className="text-subtle">Final answer: </span>{d.structuredOutputJson.finalMessage}</p>
        )}
      </Card>
    </>
  );
}
