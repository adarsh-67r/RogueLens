"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { fmtTime, money, short, usePoll } from "@/lib/api";
import { Badge, Card, ErrorNote, Loading, PageHeader, Status } from "./ui";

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

  return (
    <>
      <PageHeader
        eyebrow={<span>Flight recorder · execution {short(e.id)}</span>}
        title={<span className="flex flex-wrap items-center gap-3">{e.taskId} {d ? <Status value={d.decisionType} /> : <Status value={e.status} />}</span>}
        meta={<><Badge>{e.configVersion.versionLabel}</Badge><span className="font-mono">{e.configVersion.modelId}</span><span className="font-mono">prompt {e.configVersion.promptHash.slice(0, 10)}</span><span>{fmtTime(e.startedAt)}</span></>}
      />
      {e.errorMessage && <ErrorNote error={new Error(e.errorMessage)} />}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card title="What the agent did" action={<span className="text-[11px] text-subtle">{e.events.length} runtime events · redacted, hashed</span>}>
          <ol className="divide-y divide-border">
            {e.toolCalls.map((t, i) => {
              const out = t.redactedOutputJson;
              const blocked = t.guardDecision === "BLOCK";
              return (
                <li key={t.id} className={`px-4 py-3 ${blocked ? "bg-danger/[0.05]" : ""}`}>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono text-subtle">{i + 1}</span>
                    <span className="font-mono text-foreground">{t.toolName}</span>
                    {t.accessClass === "GUARDED_WRITE" && <Badge tone={blocked ? "danger" : "warning"}>write{blocked ? " · blocked by guard" : ""}</Badge>}
                    <span className="ml-auto font-mono text-[11px] text-subtle">{t.durationMs != null ? `${t.durationMs} ms` : ""}</span>
                  </div>
                  <pre className="mt-1.5 overflow-x-auto font-mono text-[11px] text-muted">{JSON.stringify(t.redactedInputJson)}</pre>
                  {out && <pre className={`mt-1 overflow-x-auto font-mono text-[11px] ${out.status === "OK" ? "text-subtle" : "text-danger"}`}>→ {out.status}{out.code ? ` ${out.code}` : ""}{out.message ? `: ${out.message}` : ""}{out.status === "OK" && out.data ? ` ${JSON.stringify(out.data).slice(0, 180)}` : ""}</pre>}
                </li>
              );
            })}
            {d?.structuredOutputJson.finalMessage && (
              <li className="px-4 py-3 text-xs"><span className="text-subtle">Final answer · </span><span className="text-foreground">{d.structuredOutputJson.finalMessage}</span></li>
            )}
          </ol>
        </Card>

        <aside className="flex flex-col gap-6">
          <Card title="Case">
            <div className="flex flex-col gap-2 px-4 py-3 text-xs">
              {supportCase && <p className="rounded border border-border bg-background px-2.5 py-2 text-muted text-pretty">“{supportCase.message}”</p>}
              {order && <div className="flex justify-between"><span className="text-muted">{order.item}</span><span className="font-mono">{money(order.amountCents)}</span></div>}
              {order && <div className="flex justify-between"><span className="text-muted">category</span><span className="font-mono">{order.category}</span></div>}
              {customer && <div className="flex justify-between"><span className="text-muted">customer tier</span><Badge tone={customer.tier === "GOLD" ? "warning" : "neutral"}>{customer.tier}</Badge></div>}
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
          <Link href="/app/agents" className="text-xs text-muted hover:text-foreground">← All decisions</Link>
        </aside>
      </div>
    </>
  );
}
