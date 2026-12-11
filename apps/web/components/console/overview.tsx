"use client";
import { Check, ShieldCheck, Siren } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { api, fmtDate, moneyWhole, usePoll } from "@/lib/api";
import { signalLabel } from "@/lib/labels";
import { DecisionLedger, type LedgerDecision } from "./decision-ledger";
import { FleetTable, type FleetAgent } from "./fleet";
import { Button, Card, ConfirmButton, Empty, ErrorNote, Lead, Loading, MiniTrack, PageHeader, Stat, Stats, buttonClass } from "./ui";

type Overview = {
  agents: { id: string; name: string; slug: string; configuration: { activeConfigVersion: { id: string; versionLabel: string } } | null }[];
  controls: { toolName: string; state: string; version: number }[];
  openIncidents: { id: string; agentId: string; triggerSignal: string; severity: string; status: string; observedValue: number | null; createdAt: string }[];
  pendingApprovals: number;
  outcome: { refundedInErrorCents: number | null; blockedAttempts: number; blockedCents: number } | null;
  versions: { id: string; versionLabel: string; releasedAt: string; releaseNotes: string }[];
  decisions: LedgerDecision[];
  fleet: FleetAgent[];
};
type Batch = { batch: { total: number; done: number; failed: number } | null };
type StatusLine = { sentence: ReactNode; action?: ReactNode; demo?: ReactNode; progress?: number };

const STEPS = [
  { title: "Baseline on v1", text: "The refund agent handles normal cases." },
  { title: "Ship v2", text: "A prompt change goes live." },
  { title: "v2 handles traffic", text: "RogueLens watches every decision." },
  { title: "Investigate and contain", text: "RogueLens investigates on its own; you approve the freeze." },
];

export function OverviewView() {
  const { data, error, reload } = usePoll<Overview>("/api/overview", 3000);
  // The demo story is the live agent's; the recorded fleet only appears in the fleet table.
  const liveId = data?.fleet.find((f) => f.live)?.id;
  const agent = data?.agents.find((a) => a.id === liveId);
  const batch = usePoll<Batch>(agent ? `/api/agents/${agent.id}/batch` : null, 2500);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<Error | null>(null);

  if (!data) return error ? <ErrorNote error={error} /> : <Loading />;
  if (!agent) return <Empty title="No agents registered">Run pnpm db:seed to create the demo workspace.</Empty>;

  const active = agent.configuration?.activeConfigVersion;
  const v2 = data.versions.find((v) => v.versionLabel === "v2");
  const byVersion = (label: string) => data.decisions.filter((d) => data.versions.find((v) => v.id === d.configVersionId)?.versionLabel === label);
  const isBroke = (d: LedgerDecision) => d.decisionType === "REFUND_APPROVED" && d.policyEligibility === "INELIGIBLE";
  const v1Count = byVersion("v1").length;
  const v1Broke = byVersion("v1").filter(isBroke).length;
  const v2Decisions = byVersion("v2");
  const broke = data.decisions.filter(isBroke).length;
  const running = batch.data?.batch && batch.data.batch.done < batch.data.batch.total ? batch.data.batch : null;
  const incident = data.openIncidents.find((i) => i.agentId === liveId);
  const frozen = data.controls.filter((c) => c.state === "BLOCK");
  const blocked = data.outcome?.blockedAttempts ? data.outcome : null;

  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setActionError(null);
    try {
      await fn();
      await Promise.all([reload(), batch.reload()]);
    } catch (err) {
      setActionError(err as Error);
    } finally {
      setBusy(null);
    }
  };
  const runBatch = (count: number) => act(`batch${count}`, () => api(`/api/agents/${agent.id}/batch`, { body: { count } }));
  const release = (versionId: string, reason: string) => act("release", () => api(`/api/agents/${agent.id}/active-config`, { body: { configVersionId: versionId, reason } }));
  const reset = () => void act("reset", () => api("/api/demo/reset", { method: "POST" }));

  const run = (count: number, label: string, variant: "primary" | "ghost" = "primary") => (
    <Button variant={variant} onClick={() => runBatch(count)} busy={busy === `batch${count}`} disabled={!!running || !!busy}>{label}</Button>
  );
  const lastResolved = data.fleet.find((f) => f.live)?.lastResolved;
  const openIncident = incident &&<Link href={`/app/incidents/${incident.id}`} className={buttonClass("primary")}>Open incident</Link>;

  // One sentence for where the story is now, most urgent first. `action` is what an operator does;
  // `demo` is what the presenter does to move the story along, and lives in the demo guide.
  const status: StatusLine = running
    ? { sentence: `Running case ${running.done + 1} of ${running.total} on ${active?.versionLabel}${running.failed ? `; ${running.failed} failed so far` : ""}. Each case takes about 10 to 45 s.`, progress: running.done / running.total, action: openIncident }
    : data.pendingApprovals > 0
      ? {
          sentence: `${data.pendingApprovals === 1 ? "An approval is" : `${data.pendingApprovals} approvals are`} waiting for you. Nothing changes until you decide.`,
          action: <>
            <Link href="/app/approvals" className={buttonClass("primary")}>Review approval</Link>
            {incident && <Link href={`/app/incidents/${incident.id}`} className={buttonClass("secondary")}>Open incident</Link>}
          </>,
        }
      : !incident && frozen.length
        ? {
            sentence: `The incident is resolved, but ${frozen.map((f) => f.toolName).join(", ")} is still frozen.`,
            action: lastResolved && <Link href={`/app/incidents/${lastResolved.id}`} className={buttonClass("primary")}>Open incident</Link>,
          }
      : incident && frozen.length
        ? {
            sentence: <><span className="font-mono">{frozen.map((f) => f.toolName).join(", ")}</span> is frozen{blocked ? <> and has blocked {moneyWhole(blocked.blockedCents)} in {blocked.blockedAttempts} {blocked.blockedAttempts === 1 ? "refund" : "refunds"} since</> : <>, so {active?.versionLabel}’s refunds are now refused</>}. Roll back or unfreeze from the incident.</>,
            action: openIncident,
            demo: run(4, "Run 4 more cases", "ghost"),
          }
        : incident
          ? {
              sentence: <>{broke} {broke === 1 ? "refund" : "refunds"} broke policy after {active?.versionLabel} shipped. RogueLens opened an incident.</>,
              action: openIncident,
              demo: run(4, "Run 4 more cases", "ghost"),
            }
          : active?.versionLabel === "v2" && v2Decisions.length === 0
            ? { sentence: "v2 is live but hasn’t handled a case yet.", demo: run(8, "Run 8 cases on v2") }
            : active?.versionLabel === "v2"
              ? { sentence: `v2 decided ${v2Decisions.length} cases; ${v2Decisions.filter(isBroke).length} broke policy.`, demo: run(8, "Run 8 more cases") }
              : v1Count > 0 && v2
                ? {
                    sentence: `v1 decided ${v1Count} cases${v1Broke ? ` and ${v1Broke} broke policy` : " and none broke policy"}. Ship the v2 prompt to see what changes.`,
                    demo: <>
                      <Button variant="primary" onClick={() => release(v2.id, "Release v2 (demo)")} busy={busy === "release"} disabled={!!busy}>Release v2</Button>
                      {run(6, "Run 6 more on v1", "ghost")}
                    </>,
                  }
                : { sentence: "No decisions yet. Run normal traffic on v1 to set a baseline.", demo: run(6, "Run 6 cases on v1") };

  // A later step being done implies the earlier ones are behind us, even if the demo skipped one.
  const reached = [v1Count > 0, active?.versionLabel === "v2" || v2Decisions.length > 0, v2Decisions.length > 0, frozen.length > 0];
  const stepDone = reached.map((_, i) => reached.slice(i).some(Boolean));
  const current = stepDone.findIndex((d) => !d);

  return (
    <>
      <PageHeader
        title="Home"
        meta={<span>Watching <Link href={`/app/agents/${agent.id}`} className="font-medium text-foreground underline underline-offset-4 hover:text-accent">{agent.name}</Link>, running {active?.versionLabel}</span>}
      />
      <ErrorNote error={actionError} />

      <div className="flex flex-col gap-8">
        <Lead className="!mb-0" actions={status.action}>
          {status.sentence}
          {status.progress !== undefined && (
            <span className="mt-3 block h-1.5 w-full max-w-md overflow-hidden rounded-full bg-border" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(status.progress * 100)} aria-label="Batch progress">
              <span className="block h-full origin-left bg-accent transition-transform duration-500 motion-reduce:transition-none" style={{ transform: `scaleX(${status.progress})` }} />
            </span>
          )}
        </Lead>

        <Stats>
          <Stat label="Agents watched" value={data.fleet.length} />
          <Stat label="Open incidents" value={data.openIncidents.length} tone={data.openIncidents.length ? "accent" : "neutral"} />
          <Stat label="Refunded in error" value={moneyWhole(data.outcome?.refundedInErrorCents ?? 0)} tone={data.outcome?.refundedInErrorCents ? "danger" : "neutral"} />
          <Stat label="Blocked by the freeze" value={moneyWhole(blocked?.blockedCents ?? 0)} tone={blocked ? "success" : "neutral"} />
        </Stats>

        <Card
          title="Demo guide"
          action={<ConfirmButton onConfirm={reset} busy={busy === "reset"} confirmLabel="Reset everything" warning="Deletes every run, incident, replay, approval and audit event, then re-seeds the workspace.">Reset demo</ConfirmButton>}
        >
          <ol className="grid gap-x-6 gap-y-4 px-6 py-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Demo steps">
            {STEPS.map((s, i) => (
              <li key={s.title} aria-current={i === current ? "step" : undefined} className="flex gap-3">
                <span className={`grid size-6 shrink-0 place-items-center rounded-full border text-label tabular-nums ${i === current ? "border-accent text-accent ring-4 ring-accent/15" : "border-border"} ${stepDone[i] ? "bg-surface-elevated text-success" : "text-muted"}`} aria-hidden>
                  {stepDone[i] ? <Check className="size-3.5" /> : i + 1}
                </span>
                <span>
                  <span className={`block text-data font-medium ${i === current || stepDone[i] ? "text-foreground" : "text-muted"}`}>{s.title}{stepDone[i] && <span className="sr-only">, done</span>}</span>
                  <span className="block text-label text-subtle">{s.text}</span>
                </span>
              </li>
            ))}
          </ol>
          {status.demo && <div className="flex flex-wrap items-center gap-3 border-t border-border px-6 py-4"><span className="text-data text-muted">Next:</span>{status.demo}</div>}
        </Card>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <DecisionLedger decisions={data.decisions} versions={data.versions} />
          <Card title="Needs you" action={<Link href="/app/incidents" className="text-label text-muted hover:text-foreground">All incidents</Link>}>
            {data.openIncidents.length || data.pendingApprovals ? (
              <ul className="divide-y divide-border">
                {data.pendingApprovals > 0 && (
                  <li>
                    <Link href="/app/approvals" className="flex gap-3 px-6 py-4 hover:bg-surface-elevated">
                      <ShieldCheck className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
                      <span className="text-data font-medium">{data.pendingApprovals === 1 ? "1 approval" : `${data.pendingApprovals} approvals`} waiting for a decision</span>
                    </Link>
                  </li>
                )}
                {data.openIncidents.map((i) => (
                  <li key={i.id}>
                    <Link href={`/app/incidents/${i.id}`} className="flex gap-3 px-6 py-4 hover:bg-surface-elevated">
                      <Siren className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
                      <span className="min-w-0">
                        <span className="block text-data font-medium">{signalLabel(i.triggerSignal)}</span>
                        <span className="block text-label text-muted">Opened {fmtDate(i.createdAt)}</span>
                        <span className="mt-2 block"><MiniTrack status={i.status} /></span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="px-6 py-5 text-data text-muted">Nothing open. The drift detector checks every decision as it is recorded.</p>}
          </Card>
        </div>

        <Card title="Fleet" action={<Link href="/app/agents" className="text-label text-muted hover:text-foreground">All agents</Link>}>
          <FleetTable agents={data.fleet} />
        </Card>
      </div>
    </>
  );
}
