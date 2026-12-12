"use client";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { fmtDate, fmtTime, short, usePoll } from "@/lib/api";
import { actorLabel, auditLabel, signalLabel } from "@/lib/labels";
import { ApprovalPanel, ApprovalRow, isWaiting, type Approval } from "./approval-panel";
import { Card, Empty, ErrorNote, Lead, Loading, MiniTrack, PageHeader, Status, buttonClass } from "./ui";

type Incident = { id: string; triggerSignal: string; severity: string; status: string; sampleSize: number; createdAt: string; agent: { name: string } };

const isOpen = (i: Incident) => !["RESOLVED", "DISMISSED"].includes(i.status);

function IncidentList({ title, items }: { title: string; items: Incident[] }) {
  return (
    <Card title={title}>
      <ul className="divide-y divide-border">
        {items.map((i) => (
          <li key={i.id}>
            <Link href={`/app/incidents/${i.id}`} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-6 py-4 hover:bg-surface-elevated">
              <span className="min-w-0 flex-1 basis-64">
                <span className="block text-data font-medium">{signalLabel(i.triggerSignal)}</span>
                <span className="block text-label text-muted">{i.agent.name}, {i.sampleSize} flagged {i.sampleSize === 1 ? "decision" : "decisions"}, opened {fmtDate(i.createdAt)}</span>
              </span>
              <MiniTrack status={i.status} />
              <span className="flex w-32 justify-start"><Status value={i.status} /></span>
              <Status value={i.severity} />
              <ChevronRight className="size-4 text-subtle max-sm:hidden" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function IncidentsView() {
  const { data, error } = usePoll<{ items: Incident[] }>("/api/incidents", 4000);
  const open = data?.items.filter(isOpen) ?? [];
  const closed = data?.items.filter((i) => !isOpen(i)) ?? [];
  return (
    <>
      <PageHeader title="Incidents" meta="Opened automatically when an agent’s decisions drift from its baseline." />
      <ErrorNote error={error} />
      {!data ? <Loading /> : (
        <>
          <Lead actions={open[0] && <Link href={`/app/incidents/${open[0].id}`} className={buttonClass("primary")}>Open the latest incident</Link>}>
            {open.length === 0
              ? data.items.length ? "Nothing is open. Every incident so far is resolved or dismissed." : "No incidents yet. The drift detector checks each decision as it is recorded."
              : `${open.length === 1 ? "One incident is" : `${open.length} incidents are`} open. The latest was opened on ${open[0].agent.name} after ${open[0].sampleSize} flagged ${open[0].sampleSize === 1 ? "decision" : "decisions"}.`}
          </Lead>
          <div className="flex flex-col gap-6">
            {data.items.length === 0 && <Card><Empty title="Nothing to list">Ship v2 and run its traffic from Home.</Empty></Card>}
            {open.length > 0 && <IncidentList title="Open" items={open} />}
            {closed.length > 0 && <IncidentList title="Resolved" items={closed} />}
          </div>
        </>
      )}
    </>
  );
}

type ApprovalWithIncident = Approval & { incident: { id: string; triggerSignal: string } };

export function ApprovalsView() {
  const { data, error, reload } = usePoll<{ items: ApprovalWithIncident[]; versions: { id: string; versionLabel: string }[] }>("/api/approvals", 3000);
  const pending = data?.items.filter(isWaiting) ?? [];
  const versionLabel = (a: Approval) => (a.actionType === "SWITCH_CONFIG_VERSION" ? data?.versions.find((v) => v.id === a.targetState)?.versionLabel : undefined);
  const history = data?.items.filter((a) => !isWaiting(a)) ?? [];
  return (
    <>
      <PageHeader title="Approvals" meta="RogueLens never freezes, unfreezes or rolls back an agent on its own. Each change waits here for a signed-in operator." />
      <ErrorNote error={error} />
      {!data ? <Loading /> : (
        <div className="flex flex-col gap-6">
          <Lead className="!mb-2">
            {pending.length === 0
              ? "Nothing is waiting for you. Freezes, unfreezes and rollbacks appear here when RogueLens or an operator asks for one."
              : `${pending.length === 1 ? "One change is" : `${pending.length} changes are`} waiting for your decision. Nothing happens until you approve.`}
          </Lead>
          {pending.map((a) => (
            <div key={a.id}>
              <Link href={`/app/incidents/${a.incident.id}`} className="mb-2 inline-block text-label text-muted hover:text-foreground">From incident {short(a.incident.id)}: {signalLabel(a.incident.triggerSignal)}</Link>
              <ApprovalPanel approval={a} versionLabel={versionLabel(a)} onDecided={reload} />
            </div>
          ))}
          <Card title="History">
            {history.length === 0 ? <Empty title="No decisions yet" /> : (
              <div className="divide-y divide-border">{history.map((a) => <ApprovalRow key={a.id} approval={a} versionLabel={versionLabel(a)} />)}</div>
            )}
          </Card>
        </div>
      )}
    </>
  );
}

type Audit = { id: string; actorType: string; actorId: string | null; action: string; resourceType: string; resourceId: string | null; afterStateJson: unknown; eventHash: string; previousEventHash: string | null; occurredAt: string };

const day = (iso: string) => new Date(iso).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });

export function AuditView() {
  const { data, error } = usePoll<{ items: Audit[] }>("/api/audit-events", 5000);
  const items = data?.items ?? [];
  const linked = (i: number) => i === items.length - 1 || items[i + 1]?.eventHash === items[i].previousEventHash;
  const breaks = items.filter((_, i) => !linked(i)).length;
  const days = [...new Set(items.map((e) => day(e.occurredAt)))];
  return (
    <>
      <PageHeader title="Audit log" meta="Append-only. Each event’s hash covers the one before it, so editing history breaks the chain." />
      <ErrorNote error={error} />
      {!data ? <Loading /> : items.length === 0 ? <Card><Empty title="Nothing recorded yet" /></Card> : (
        <>
          <Lead>
            {breaks
              ? `The hash chain is broken in ${breaks} ${breaks === 1 ? "place" : "places"}: an event was changed after it was written. The broken links are marked in red below.`
              : `${items.length} events recorded, the newest ${fmtDate(items[0].occurredAt)}. The hash chain is intact.`}
          </Lead>
          <div className="flex flex-col gap-6">
            {days.map((d) => (
              <Card key={d} title={d}>
                <ol className="divide-y divide-border">
                  {items.map((e, i) => day(e.occurredAt) !== d ? null : (
                    <li key={e.id}>
                      <details className="group">
                        <summary className="flex cursor-pointer flex-wrap items-center gap-x-5 gap-y-1 px-6 py-3.5 text-data hover:bg-surface-elevated">
                          <ChevronRight className="size-4 text-subtle transition-transform group-open:rotate-90" aria-hidden />
                          <span className="w-24 text-label text-subtle tabular-nums">{fmtTime(e.occurredAt)}</span>
                          <span className="min-w-0 flex-1 basis-48 font-medium">{auditLabel(e.action)}</span>
                          <span className="text-label text-muted">by {actorLabel(e.actorType)}</span>
                          {!linked(i) && <span className="text-label font-medium text-danger">Chain broken</span>}
                        </summary>
                        <dl className="grid gap-x-4 gap-y-1 px-6 pb-4 pl-[3.75rem] font-mono text-label text-muted sm:grid-cols-[7rem_1fr]">
                          <dt className="text-subtle">event</dt><dd>{e.action}</dd>
                          <dt className="text-subtle">actor</dt><dd className="break-all">{e.actorId ?? "none"}</dd>
                          <dt className="text-subtle">hash</dt><dd className="break-all">{e.eventHash}</dd>
                          {e.afterStateJson != null && <><dt className="text-subtle">after</dt><dd className="break-all">{JSON.stringify(e.afterStateJson)}</dd></>}
                        </dl>
                      </details>
                    </li>
                  ))}
                </ol>
              </Card>
            ))}
          </div>
        </>
      )}
    </>
  );
}
