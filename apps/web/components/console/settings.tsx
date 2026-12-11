"use client";
import { useState } from "react";
import { api, fmtDate, usePoll } from "@/lib/api";
import { Badge, Card, ConfirmButton, ErrorNote, Lead, Loading, PageHeader } from "./ui";

type Health = { status: string; db: string; trueforge: { status: string; latencyMs: number } };
type Thresholds = {
  refundRateSpike?: { relativeLift: number; absoluteDelta: number; highRelativeLift: number };
  escalationRateDrop?: { relativeDrop: number; absoluteDelta: number };
  policyIneligibleRefund?: { minCount: number };
  writeToolAnomaly?: { maxRetriesPerExecution: number; burstMultiplier: number; minSampleSize: number };
  learned?: { fromVersion: string; sampleSize: number; latencyP95Ms: number | null; toolErrorRate: number };
};
type Settings = {
  demoMode: boolean; mcp: string; models: { agent: string; investigator: string }; refundBreakerInr: number;
  baselines: {
    id: string; windowSpec: string; minSampleSize: number; refundRateBaseline: number; escalationRateBaseline: number; isSeeded: boolean; validFrom: string;
    thresholdsJson: Thresholds; agent: { id: string; name: string }; configVersion: { versionLabel: string };
  }[];
};

const pct = (n: number) => `${Math.round(n * 100)}%`;
const Up = ({ ok }: { ok: boolean }) => <Badge tone={ok ? "success" : "danger"}>{ok ? "Up" : "Down"}</Badge>;
const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="flex items-center justify-between gap-4 px-6 py-3.5 text-data"><span className="text-muted">{k}</span><span className="text-right text-foreground tabular-nums">{v}</span></div>
);

export function SettingsView() {
  const health = usePoll<Health>("/api/health", 5000);
  const settings = usePoll<Settings>("/api/settings", 10000);
  const [busy, setBusy] = useState(false);
  const [learning, setLearning] = useState<string | null>(null);
  const [learnError, setLearnError] = useState<Error | null>(null);
  const learn = async (agentId: string) => {
    setLearning(agentId);
    setLearnError(null);
    try { await api(`/api/agents/${agentId}/baselines`, { body: {} }); await settings.reload(); } catch (err) { setLearnError(err as Error); } finally { setLearning(null); }
  };
  const [err, setErr] = useState<Error | null>(null);
  if (!settings.data) return settings.error ? <ErrorNote error={settings.error} /> : <Loading />;
  const s = settings.data;
  const h = health.data;

  const down = h ? [h.db !== "ok" && "the database", h.trueforge.status !== "ok" && "TrueForge", s.mcp !== "ok" && "the MCP server"].filter(Boolean) as string[] : [];
  const reset = async () => {
    setBusy(true);
    setErr(null);
    try { await api("/api/demo/reset", { method: "POST" }); } catch (e) { setErr(e as Error); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="Settings" meta={<span>Thresholds come from each agent&rsquo;s newest baseline, seeded or learned from its own clean runs; secrets stay on the server.</span>} />
      <ErrorNote error={err} />
      <Lead>
        {!h ? "Checking the services…" : down.length
          ? `${down.join(" and ")} ${down.length === 1 ? "is" : "are"} down, so new cases and investigations will fail until ${down.length === 1 ? "it is" : "they are"} back.`
          : `Every service is up. The agent runs on ${s.models.agent} and the investigator on ${s.models.investigator}.`}
      </Lead>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card title="Services">
          <div className="divide-y divide-border">
            <Row k="Database (Neon Postgres)" v={h ? <Up ok={h.db === "ok"} /> : "…"} />
            <Row k="TrueForge" v={h ? <span className="flex items-center gap-2">{h.trueforge.status === "ok" && <span className="text-subtle">{h.trueforge.latencyMs} ms</span>}<Up ok={h.trueforge.status === "ok"} /></span> : "…"} />
            <Row k="MCP server (business, control, replay)" v={<Up ok={s.mcp === "ok"} />} />
            <Row k="Monitored agent model" v={s.models.agent} />
            <Row k="Investigator model" v={s.models.investigator} />
          </div>
          {health.error && <p className="px-6 pb-4 text-data text-danger">{health.error.message}</p>}
        </Card>

        <Card className="!border-danger/30" title="Reset demo data" action={<Badge>{s.demoMode ? "DEMO_MODE on" : "DEMO_MODE off"}</Badge>}>
          <p className="px-6 pt-1 text-data text-muted text-pretty">
            Wipes every run, incident, replay, approval and audit event, then re-seeds the synthetic workspace: refund-agent on v1, both tools allowed.
          </p>
          <div className="px-6 py-5">
            <ConfirmButton variant="secondary" onConfirm={reset} busy={busy} disabled={!s.demoMode} confirmLabel="Reset everything" warning="Deletes every run, incident, replay, approval and audit event, then re-seeds the workspace.">Reset demo</ConfirmButton>
            {!s.demoMode && <p className="mt-2 text-label text-subtle">Reset is refused unless the API runs with DEMO_MODE=true.</p>}
          </div>
        </Card>
      </div>

      <h2 className="mt-12 mb-4 text-title font-medium">Spend limit</h2>
      <Card>
        <div className="divide-y divide-border">
          <Row k="Refunds per agent in any 10 minutes" v={`₹${s.refundBreakerInr.toLocaleString("en-IN")}`} />
          <Row k="Past the limit" v="issue_refund needs approval, and an incident opens. No model involved." />
        </div>
      </Card>

      <h2 className="mt-12 mb-4 text-title font-medium">When the drift detector fires</h2>
      <p className="mb-4 max-w-3xl text-data text-muted">Each signal has its own severity. An incident opens only for MEDIUM or HIGH; two different MEDIUM signals together make it HIGH. A learned baseline refuses a version that is an incident&rsquo;s suspect.</p>
      {learnError && <ErrorNote error={learnError} />}
      <div className={`grid items-start gap-6 ${s.baselines.length > 1 ? "lg:grid-cols-2" : ""}`}>
        {s.baselines.map((b, i) => {
          const t = b.thresholdsJson;
          const inUse = s.baselines.findIndex((x) => x.agent.id === b.agent.id) === i;
          return (
            <Card key={b.id} title={<span>{b.agent.name}, baseline from <span className="font-mono">{b.configVersion.versionLabel}</span></span>} action={<span className="flex items-center gap-3 text-label text-subtle">since {fmtDate(b.validFrom)}{b.isSeeded ? ", seeded" : ", learned"}{inUse
                ? <button type="button" className="text-foreground underline-offset-2 hover:underline disabled:opacity-50" disabled={!!learning} onClick={() => learn(b.agent.id)}>{learning === b.agent.id ? "Learning…" : "Learn from active version"}</button>
                : <Badge>Superseded</Badge>}</span>}>
              <div className="divide-y divide-border">
                <Row k="Baseline refund rate" v={pct(b.refundRateBaseline)} />
                <Row k="Baseline escalation rate" v={pct(b.escalationRateBaseline)} />
                <Row k="Minimum sample for rate signals" v={`${b.minSampleSize} decisions`} />
                {t.policyIneligibleRefund && <Row k="Refunds the policy forbids" v={`${t.policyIneligibleRefund.minCount} refund (any sample size)`} />}
                {t.refundRateSpike && <Row k="Refund rate jumps" v={`+${pct(t.refundRateSpike.relativeLift)} and +${pct(t.refundRateSpike.absoluteDelta)} pts; HIGH at +${pct(t.refundRateSpike.highRelativeLift)}`} />}
                {t.escalationRateDrop && <Row k="Fewer cases sent to a human" v={`−${pct(t.escalationRateDrop.relativeDrop)} and −${pct(t.escalationRateDrop.absoluteDelta)} pts`} />}
                <Row k="A write tool is called too often" v="3+ calls to one write tool in one run" />
                <Row k="A tool call repeats (loop)" v="Same call 3+ times in one run, MEDIUM" />
                <Row k="Tool errors rise" v={`+20 pts over ${pct(t.learned?.toolErrorRate ?? 0)}, 10+ calls; the freeze's refusals don't count`} />
                <Row k="Runs slow down" v={t.learned?.latencyP95Ms ? `p95 over ${Math.round(t.learned.latencyP95Ms * 2 / 1000)} s, LOW only, never opens an incident` : "Off until a baseline is learned"} />
                {t.learned && <Row k="Learned from" v={`${t.learned.sampleSize} decisions of ${t.learned.fromVersion}`} />}
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
