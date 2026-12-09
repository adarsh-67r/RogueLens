"use client";
import Link from "next/link";
import { fmtDate, short, usePoll } from "@/lib/api";
import { ApprovalPanel, ApprovalRow, type Approval } from "./approval-panel";
import { Card, Empty, ErrorNote, Lead, Loading, PageHeader, Status, buttonClass } from "./ui";

type Incident = { id: string; triggerSignal: string; severity: string; status: string; sampleSize: number; createdAt: string; agent: { name: string } };

export function IncidentsView() {
  const { data, error } = usePoll<{ items: Incident[] }>("/api/incidents", 4000);
  const open = data?.items.filter((i) => !["RESOLVED", "DISMISSED"].includes(i.status)) ?? [];
  return (
    <>
      <PageHeader title="Incidents" meta="Opened automatically when an agent’s decisions drift from its baseline." />
      <ErrorNote error={error} />
      {data && (
        <Lead actions={open[0] && <Link href={`/app/incidents/${open[0].id}`} className={buttonClass("primary")}>Open the latest incident</Link>}>
          {open.length === 0
            ? data.items.length ? "Nothing is open. Every incident so far is resolved or dismissed." : "No incidents yet. The drift detector checks each decision as it is recorded."
            : `${open.length === 1 ? "One incident is" : `${open.length} incidents are`} open. The latest was opened on ${open[0].agent.name} after ${open[0].sampleSize} flagged ${open[0].sampleSize === 1 ? "decision" : "decisions"}.`}
        </Lead>
      )}
      <Card>
        {!data ? <Loading /> : data.items.length === 0 ? <Empty title="Nothing to list">Ship v2 and run its traffic from the overview.</Empty> : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border text-subtle"><tr>{["Severity", "Signal", "Agent", "Decisions", "Status", "Opened"].map((h) => <th key={h} className="px-4 py-2 font-normal">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-border">
              {data.items.map((i) => (
                <tr key={i.id} className="hover:bg-surface-elevated">
                  <td className="px-4 py-3"><Status value={i.severity} /></td>
                  <td className="px-4 py-3"><Link href={`/app/incidents/${i.id}`} className="font-mono text-foreground hover:underline">{i.triggerSignal}</Link></td>
                  <td className="px-4 py-3 text-muted">{i.agent.name}</td>
                  <td className="px-4 py-3 text-muted tabular-nums">{i.sampleSize}</td>
                  <td className="px-4 py-3"><Status value={i.status} /></td>
                  <td className="px-4 py-3 text-subtle">{fmtDate(i.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}

type ApprovalWithIncident = Approval & { incident: { id: string; triggerSignal: string } };

export function ApprovalsView() {
  const { data, error, reload } = usePoll<{ items: ApprovalWithIncident[] }>("/api/approvals", 3000);
  const pending = data?.items.filter((a) => a.status === "PENDING") ?? [];
  return (
    <>
      <PageHeader title="Approvals" meta="RogueLens never freezes, unfreezes or rolls back an agent on its own. Each change waits here for a signed-in operator." />
      <ErrorNote error={error} />
      {!data ? <Loading /> : (
        <div className="flex flex-col gap-8">
          <Lead className="!mb-2">
            {pending.length === 0
              ? "Nothing is waiting for you. Freezes, unfreezes and rollbacks appear here when RogueLens or an operator asks for one."
              : `${pending.length === 1 ? "One change is" : `${pending.length} changes are`} waiting for your decision. Nothing happens until you approve.`}
          </Lead>
          {pending.map((a) => (
            <div key={a.id}>
              <Link href={`/app/incidents/${a.incident.id}`} className="mb-2 inline-block text-label text-muted hover:text-foreground">From incident {short(a.incident.id)}, <span className="font-mono">{a.incident.triggerSignal}</span></Link>
              <ApprovalPanel approval={a} onDecided={reload} />
            </div>
          ))}
          <Card title="History">
            {data.items.filter((a) => a.status !== "PENDING").length === 0 ? <Empty title="No decisions yet" /> : (
              <div className="divide-y divide-border">{data.items.filter((a) => a.status !== "PENDING").map((a) => <ApprovalRow key={a.id} approval={a} />)}</div>
            )}
          </Card>
        </div>
      )}
    </>
  );
}

type Audit = { id: string; actorType: string; actorId: string | null; action: string; resourceType: string; resourceId: string | null; afterStateJson: unknown; eventHash: string; previousEventHash: string | null; occurredAt: string };

export function AuditView() {
  const { data, error } = usePoll<{ items: Audit[] }>("/api/audit-events", 5000);
  const breaks = data?.items.filter((e, i) => i < data.items.length - 1 && data.items[i + 1]?.eventHash !== e.previousEventHash).length ?? 0;
  return (
    <>
      <PageHeader title="Audit log" meta="Append-only. Each event’s hash covers the one before it, so editing history breaks the chain." />
      <ErrorNote error={error} />
      {data && data.items.length > 0 && (
        <Lead>
          {breaks
            ? `The hash chain is broken in ${breaks} ${breaks === 1 ? "place" : "places"}: an event was changed after it was written. The broken links are marked in red below.`
            : `${data.items.length} events recorded, the newest ${fmtDate(data.items[0].occurredAt)}. The hash chain is intact.`}
        </Lead>
      )}
      <Card>
        {!data ? <Loading /> : data.items.length === 0 ? <Empty title="Nothing recorded yet" /> : (
          <ol className="divide-y divide-border">
            {data.items.map((e, i) => {
              const linked = i === data.items.length - 1 || data.items[i + 1]?.eventHash === e.previousEventHash;
              return (
                <li key={e.id} className="grid grid-cols-[110px_1fr_auto] items-start gap-4 px-4 py-3 text-xs">
                  <span className="text-subtle">{fmtDate(e.occurredAt)}</span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-foreground">{e.action}</span>
                      <span className="text-muted">by {e.actorType.toLowerCase()} {e.actorId && e.actorId.length > 20 ? short(e.actorId) : e.actorId}</span>
                    </div>
                    {e.afterStateJson != null && <p className="mt-1 truncate font-mono text-label text-subtle">{JSON.stringify(e.afterStateJson)}</p>}
                  </div>
                  <span className={`font-mono text-label ${linked ? "text-subtle" : "text-danger"}`} title={linked ? "Chained to the previous event" : "Chain break"}>
                    {e.eventHash.slice(0, 10)}{linked ? "" : " ✕"}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </Card>
    </>
  );
}
