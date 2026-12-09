"use client";
import Link from "next/link";
import { useState } from "react";
import { api, fmtDate, usePoll } from "@/lib/api";
import { Badge, Button, Card, Empty, ErrorNote, Loading, PageHeader, Stat, Status } from "./ui";
import { DecisionMix } from "./decision-mix";

type Overview = {
  agents: { id: string; name: string; slug: string; configuration: { activeConfigVersion: { id: string; versionLabel: string } } | null }[];
  controls: { toolName: string; state: string; version: number }[];
  openIncidents: { id: string; triggerSignal: string; severity: string; status: string; observedValue: number | null; createdAt: string }[];
  pendingApprovals: number;
  versions: { id: string; versionLabel: string; releasedAt: string; releaseNotes: string }[];
  decisionMix: { versionId: string; versionLabel: string; decisions: number; refunds: number; denials: number; escalations: number; ineligibleRefunds: number }[];
};
type Batch = { batch: { total: number; done: number; failed: number } | null };

export function OverviewView() {
  const { data, error, reload } = usePoll<Overview>("/api/overview", 3000);
  const agent = data?.agents[0];
  const batch = usePoll<Batch>(agent ? `/api/agents/${agent.id}/batch` : null, 2500);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<Error | null>(null);

  if (!data) return error ? <ErrorNote error={error} /> : <Loading />;
  if (!agent) return <Empty title="No agents registered">Run pnpm db:seed to create the demo workspace.</Empty>;

  const active = agent.configuration?.activeConfigVersion;
  const v1 = data.versions.find((v) => v.versionLabel === "v1");
  const v2 = data.versions.find((v) => v.versionLabel === "v2");
  const mix = (label: string) => data.decisionMix.find((m) => m.versionLabel === label);
  const running = batch.data?.batch && batch.data.batch.done < batch.data.batch.total ? batch.data.batch : null;
  const incident = data.openIncidents[0];
  const bad = data.decisionMix.reduce((n, m) => n + m.ineligibleRefunds, 0);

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
  const reset = () => {
    if (!confirm("Reset the demo? This deletes every run, incident, approval and audit event, and re-seeds the workspace.")) return;
    void act("reset", () => api("/api/demo/reset", { method: "POST" }));
  };

  const steps = [
    {
      title: "Run normal traffic on v1",
      body: "The refund agent works support cases under its current prompt. Each decision is recorded with the tools it used.",
      done: (mix("v1")?.decisions ?? 0) > 0,
      action: active?.versionLabel === "v1" && <Button onClick={() => runBatch(6)} busy={busy === "batch6"} disabled={!!running}>Run 6 cases</Button>,
    },
    {
      title: "Ship the v2 prompt",
      body: v2 ? `“${v2.releaseNotes}” One line in the prompt changed.` : "",
      done: active?.versionLabel === "v2" || (mix("v2")?.decisions ?? 0) > 0,
      action: active?.versionLabel === "v1" && v2 && <Button onClick={() => release(v2.id, "Release v2 (demo)")} busy={busy === "release"} disabled={!!running}>Release v2</Button>,
    },
    {
      title: "Let v2 handle traffic",
      body: "Nothing errors. The agent keeps answering, but some refunds now break policy.",
      done: (mix("v2")?.decisions ?? 0) > 0,
      action: active?.versionLabel === "v2" && <Button onClick={() => runBatch(8)} busy={busy === "batch8"} disabled={!!running}>Run 8 cases</Button>,
    },
    {
      title: "RogueLens opens an incident",
      body: "The drift detector compares decisions to the baseline and opens an incident on its own. Investigate it from there.",
      done: !!incident,
      action: incident && <Link href={`/app/incidents/${incident.id}`} className="rounded-md bg-danger px-3 py-1.5 text-[13px] font-medium text-white hover:bg-danger/85">Open incident</Link>,
    },
  ];
  const current = steps.findIndex((s) => !s.done);

  return (
    <>
      <PageHeader
        eyebrow="Overview"
        title="Is any agent going rogue?"
        meta={<>
          <span>{agent.name}</span>
          <Badge tone="accent">running {active?.versionLabel}</Badge>
          {data.controls.map((c) => <span key={c.toolName} className="flex items-center gap-1 font-mono">{c.toolName} <Status value={c.state} /></span>)}
        </>}
        actions={<Button variant="ghost" onClick={reset} busy={busy === "reset"}>Reset demo</Button>}
      />
      <ErrorNote error={actionError} />

      <div className="mb-6 grid grid-cols-2 divide-x divide-border rounded-lg border border-border bg-surface md:grid-cols-4">
        <Stat label="Decisions recorded" value={data.decisionMix.reduce((n, m) => n + m.decisions, 0)} />
        <Stat label="Refunds that broke policy" value={bad} tone={bad ? "danger" : undefined} />
        <Stat label="Open incidents" value={data.openIncidents.length} tone={data.openIncidents.length ? "danger" : undefined} />
        <Stat label="Awaiting your approval" value={data.pendingApprovals} tone={data.pendingApprovals ? "warning" : undefined} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <Card title="Demo runbook" action={running && <Badge tone="accent" dot>case {running.done + 1} of {running.total}{running.failed ? `, ${running.failed} failed` : ""}</Badge>}>
          <ol className="divide-y divide-border">
            {steps.map((s, i) => (
              <li key={s.title} className={`flex gap-3 px-4 py-3.5 ${i === current ? "bg-surface-elevated/60" : ""}`}>
                <span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border font-mono text-[10px] ${s.done ? "border-success/50 text-success" : i === current ? "border-accent text-accent" : "border-border text-subtle"}`}>
                  {s.done ? "✓" : i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className={`text-sm ${s.done || i === current ? "text-foreground" : "text-muted"}`}>{s.title}</div>
                  <p className="mt-0.5 text-xs text-muted text-pretty">{s.body}</p>
                </div>
                <div className="shrink-0 self-center">{s.action}</div>
              </li>
            ))}
          </ol>
          <p className="border-t border-border px-4 py-2.5 text-[11px] text-subtle">
            Cases run one at a time through TrueForge on Groq’s free tier, about 10–45 s each. Rate limits are retried automatically.
          </p>
        </Card>

        <Card title="Decisions by config version">
          {data.decisionMix.some((m) => m.decisions) ? <DecisionMix mix={data.decisionMix} /> : <Empty title="No decisions yet">Run some cases from the runbook.</Empty>}
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Open incidents" action={<Link href="/app/incidents" className="text-xs text-muted hover:text-foreground">All</Link>}>
          {data.openIncidents.length ? (
            <ul className="divide-y divide-border">
              {data.openIncidents.map((i) => (
                <li key={i.id}>
                  <Link href={`/app/incidents/${i.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-elevated">
                    <Status value={i.severity} />
                    <span className="flex-1 font-mono text-xs">{i.triggerSignal}</span>
                    <Status value={i.status} />
                    <span className="text-[11px] text-subtle">{fmtDate(i.createdAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <Empty title="No open incidents">Detection runs after every completed decision.</Empty>}
        </Card>
        <Card title="Config releases">
          <ul className="divide-y divide-border">
            {data.versions.map((v) => (
              <li key={v.id} className="flex items-start gap-3 px-4 py-3">
                <span className="font-mono text-xs text-foreground">{v.versionLabel}</span>
                <span className="flex-1 text-xs text-muted text-pretty">{v.releaseNotes}</span>
                {active?.id === v.id && <Badge tone="accent">active</Badge>}
                <span className="text-[11px] text-subtle">{fmtDate(v.releasedAt)}</span>
              </li>
            ))}
          </ul>
          {v1 && active?.versionLabel !== "v1" && <p className="border-t border-border px-4 py-2.5 text-[11px] text-subtle">Rolling back to v1 needs an approval, raised from the incident.</p>}
        </Card>
      </div>
    </>
  );
}
