"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { api, fmtDate, moneyWhole, usePoll } from "@/lib/api";
import { DecisionLedger, type LedgerDecision } from "./decision-ledger";
import { FleetTable, type FleetAgent } from "./fleet";
import { Button, ConfirmButton, Empty, ErrorNote, Loading, PageHeader, Status, buttonClass } from "./ui";

type Overview = {
  agents: { id: string; name: string; slug: string; configuration: { activeConfigVersion: { id: string; versionLabel: string } } | null }[];
  controls: { toolName: string; state: string; version: number }[];
  openIncidents: { id: string; triggerSignal: string; severity: string; status: string; observedValue: number | null; createdAt: string }[];
  pendingApprovals: number;
  outcome: { blockedAttempts: number; blockedCents: number } | null;
  versions: { id: string; versionLabel: string; releasedAt: string; releaseNotes: string }[];
  decisions: LedgerDecision[];
  fleet: FleetAgent[];
};
type Batch = { batch: { total: number; done: number; failed: number } | null };
type StatusLine = { sentence: ReactNode; primary?: ReactNode; secondary?: ReactNode; progress?: number };

const STEPS = ["Baseline on v1", "Ship v2", "v2 handles traffic", "Investigate and contain"];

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
  const incident = data.openIncidents[0];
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

  const runMore = (count: number, label: string) => (
    <Button variant="ghost" onClick={() => runBatch(count)} busy={busy === `batch${count}`} disabled={!!running || !!busy}>{label}</Button>
  );
  const openIncident = incident && <Link href={`/app/incidents/${incident.id}`} className={buttonClass("primary")}>Open incident</Link>;

  // One sentence and one primary action for where the story is now, most urgent first.
  const status: StatusLine = running
    ? { sentence: `Running case ${running.done + 1} of ${running.total} on ${active?.versionLabel}${running.failed ? `; ${running.failed} failed so far` : ""}. Each case takes about 10 to 45 s.`, progress: running.done / running.total }
    : data.pendingApprovals > 0
      ? {
          sentence: `${data.pendingApprovals === 1 ? "An approval is" : `${data.pendingApprovals} approvals are`} waiting for you. Nothing changes until you decide.`,
          primary: <Link href="/app/approvals" className={buttonClass("primary")}>Review approval</Link>,
          secondary: incident && <Link href={`/app/incidents/${incident.id}`} className={buttonClass("ghost")}>Open incident</Link>,
        }
      : incident && frozen.length
        ? {
            sentence: <><span className="font-mono">{frozen.map((f) => f.toolName).join(", ")}</span> is frozen{blocked ? <> and has blocked {moneyWhole(blocked.blockedCents)} in {blocked.blockedAttempts} {blocked.blockedAttempts === 1 ? "refund" : "refunds"} since</> : <>, so {active?.versionLabel}’s refunds are now refused</>}. Roll back or unfreeze from the incident.</>,
            primary: openIncident,
            secondary: runMore(4, "Run 4 more cases"),
          }
        : incident
          ? {
              sentence: <>{broke} {broke === 1 ? "refund" : "refunds"} broke policy after {active?.versionLabel} shipped. RogueLens opened an incident.</>,
              primary: openIncident,
              secondary: runMore(4, "Run 4 more cases"),
            }
          : active?.versionLabel === "v2" && v2Decisions.length === 0
            ? { sentence: "v2 is live but hasn’t handled a case yet.", primary: <Button variant="primary" onClick={() => runBatch(8)} busy={busy === "batch8"} disabled={!!busy}>Run 8 cases on v2</Button> }
            : active?.versionLabel === "v2"
              ? { sentence: `v2 decided ${v2Decisions.length} cases; ${v2Decisions.filter(isBroke).length} broke policy.`, primary: <Button variant="primary" onClick={() => runBatch(8)} busy={busy === "batch8"} disabled={!!busy}>Run 8 more cases</Button> }
              : v1Count > 0 && v2
                ? {
                    sentence: `v1 decided ${v1Count} cases${v1Broke ? ` and ${v1Broke} broke policy` : " and none broke policy"}. Ship the v2 prompt to see what changes.`,
                    primary: <Button variant="primary" onClick={() => release(v2.id, "Release v2 (demo)")} busy={busy === "release"} disabled={!!busy}>Release v2</Button>,
                    secondary: runMore(6, "Run 6 more on v1"),
                  }
                : { sentence: "No decisions yet. Run normal traffic on v1 to set a baseline.", primary: <Button variant="primary" onClick={() => runBatch(6)} busy={busy === "batch6"} disabled={!!busy}>Run 6 cases on v1</Button> };

  // A later step being done implies the earlier ones are behind us, even if the demo skipped one.
  const reached = [v1Count > 0, active?.versionLabel === "v2" || v2Decisions.length > 0, v2Decisions.length > 0, frozen.length > 0];
  const stepDone = reached.map((_, i) => reached.slice(i).some(Boolean));
  const current = stepDone.findIndex((d) => !d);

  return (
    <>
      <PageHeader
        title="Overview"
        meta={<>
          <span className="text-foreground">{agent.name}</span>
          <span>running {active?.versionLabel}</span>
          {data.controls.map((c) => (
            <span key={c.toolName}><span className="font-mono">{c.toolName}</span> <span className={c.state === "BLOCK" ? "text-foreground" : ""}>{c.state === "BLOCK" ? "frozen" : "allowed"}</span></span>
          ))}
        </>}
        actions={<ConfirmButton onConfirm={reset} busy={busy === "reset"} confirmLabel="Reset everything" warning="Deletes every run, incident, replay, approval and audit event, then re-seeds the workspace.">Reset demo</ConfirmButton>}
      />
      <ErrorNote error={actionError} />

      <section aria-label="Current status" className="mb-12 max-w-3xl">
        <p className="text-head font-medium text-pretty" aria-live="polite">{status.sentence}</p>
        {status.progress !== undefined && (
          <div className="mt-4 h-0.5 w-full max-w-md overflow-hidden rounded-full bg-border" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(status.progress * 100)} aria-label="Batch progress">
            <div className="h-full origin-left bg-accent transition-transform duration-500 motion-reduce:transition-none" style={{ transform: `scaleX(${status.progress})` }} />
          </div>
        )}
        {(status.primary || status.secondary) && <div className="mt-5 flex flex-wrap items-center gap-2">{status.primary}{status.secondary}</div>}

        <ol className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-label" aria-label="Demo steps">
          {STEPS.map((s, i) => (
            <li key={s} aria-current={i === current ? "step" : undefined} className={`flex items-center gap-2 ${stepDone[i] ? "text-muted" : i === current ? "text-foreground" : "text-subtle"}`}>
              <span className={`grid size-[18px] place-items-center rounded-full border tabular-nums ${stepDone[i] ? "border-border" : i === current ? "border-accent text-accent" : "border-border"}`}>{stepDone[i] ? "✓" : i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
      </section>

      <DecisionLedger decisions={data.decisions} versions={data.versions} />

      <section aria-labelledby="fleet-title" className="mt-12 border-t border-border pt-8">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 id="fleet-title" className="text-title font-medium">Fleet</h2>
          <Link href="/app/agents" className="text-label text-muted hover:text-foreground">All agents</Link>
        </div>
        <FleetTable agents={data.fleet} />
      </section>

      <div className="mt-12 grid gap-x-12 gap-y-10 border-t border-border pt-8 lg:grid-cols-2">
        <section aria-labelledby="needs-title">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="needs-title" className="text-title font-medium">Needs you</h2>
            <Link href="/app/incidents" className="text-label text-muted hover:text-foreground">All incidents</Link>
          </div>
          {data.openIncidents.length || data.pendingApprovals ? (
            <ul className="divide-y divide-border">
              {data.pendingApprovals > 0 && (
                <li>
                  <Link href="/app/approvals" className="flex items-center gap-3 py-3 text-data hover:text-foreground">
                    <Status value="PENDING" />
                    <span className="flex-1">{data.pendingApprovals === 1 ? "1 approval" : `${data.pendingApprovals} approvals`} waiting for a decision</span>
                  </Link>
                </li>
              )}
              {data.openIncidents.map((i) => (
                <li key={i.id}>
                  <Link href={`/app/incidents/${i.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 text-data hover:text-foreground">
                    <Status value={i.severity} />
                    <span className="min-w-0 flex-1 truncate font-mono text-muted">{i.triggerSignal}</span>
                    <Status value={i.status} />
                    <span className="text-label text-subtle">{fmtDate(i.createdAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="py-3 text-data text-subtle">Nothing open. The drift detector checks every decision as it is recorded.</p>}
        </section>

        <section aria-labelledby="setup-title">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="setup-title" className="text-title font-medium">Agent setup</h2>
            <Link href={`/app/agents/${agent.id}`} className="text-label text-muted hover:text-foreground">Agent details</Link>
          </div>
          <dl className="divide-y divide-border text-data">
            {data.versions.map((v) => (
              <div key={v.id} className="grid grid-cols-[4rem_1fr] gap-3 py-3">
                <dt className={active?.id === v.id ? "font-medium text-foreground" : "text-muted"}>{v.versionLabel}</dt>
                <dd className="text-muted text-pretty">
                  {v.releaseNotes}
                  <span className="mt-0.5 block text-label text-subtle">{active?.id === v.id ? "Active, " : ""}released {fmtDate(v.releasedAt)}</span>
                </dd>
              </div>
            ))}
            {data.controls.map((c) => (
              <div key={c.toolName} className="grid grid-cols-[4rem_1fr] gap-3 py-3">
                <dt className="text-muted">Tool</dt>
                <dd><span className="font-mono">{c.toolName}</span> <span className={c.state === "BLOCK" ? "font-medium text-foreground" : "text-muted"}>{c.state === "BLOCK" ? `frozen (control v${c.version})` : "allowed"}</span></dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </>
  );
}
