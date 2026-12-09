"use client";
import { useState } from "react";
import { api, fmtDate, usePoll } from "@/lib/api";
import { Badge, Button, Card, ErrorNote, Loading, PageHeader } from "./ui";

type Health = { status: string; db: string; trueforge: { status: string; latencyMs: number } };
type Thresholds = {
  refundRateSpike?: { relativeLift: number; absoluteDelta: number; highRelativeLift: number };
  escalationRateDrop?: { relativeDrop: number; absoluteDelta: number };
  policyIneligibleRefund?: { minCount: number };
  writeToolAnomaly?: { maxRetriesPerExecution: number; burstMultiplier: number; minSampleSize: number };
};
type Settings = {
  demoMode: boolean; mcp: string; models: { agent: string; investigator: string };
  baselines: {
    id: string; windowSpec: string; minSampleSize: number; refundRateBaseline: number; escalationRateBaseline: number; isSeeded: boolean; validFrom: string;
    thresholdsJson: Thresholds; agent: { name: string }; configVersion: { versionLabel: string };
  }[];
};

const pct = (n: number) => `${Math.round(n * 100)}%`;
const Up = ({ ok }: { ok: boolean }) => <Badge tone={ok ? "success" : "danger"} dot>{ok ? "up" : "down"}</Badge>;
const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="flex items-center justify-between gap-4 px-4 py-2.5 text-xs"><span className="text-muted">{k}</span><span className="text-right font-mono text-foreground">{v}</span></div>
);

export function SettingsView() {
  const health = usePoll<Health>("/api/health", 5000);
  const settings = usePoll<Settings>("/api/settings", 10000);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);
  if (!settings.data) return settings.error ? <ErrorNote error={settings.error} /> : <Loading />;
  const s = settings.data;
  const h = health.data;

  const reset = async () => {
    if (!confirm("Reset the demo? This deletes every run, incident, approval and audit event, and re-seeds the workspace.")) return;
    setBusy(true);
    setErr(null);
    try { await api("/api/demo/reset", { method: "POST" }); } catch (e) { setErr(e as Error); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="Settings" meta={<span>Read-only. Thresholds come from the seeded baseline; secrets stay on the server.</span>} />
      <ErrorNote error={err} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Runtime">
          <div className="divide-y divide-border">
            <Row k="Database (Neon Postgres)" v={h ? <Up ok={h.db === "ok"} /> : "…"} />
            <Row k="TrueForge" v={h ? <span className="flex items-center gap-2">{h.trueforge.status === "ok" && <span className="text-subtle">{h.trueforge.latencyMs} ms</span>}<Up ok={h.trueforge.status === "ok"} /></span> : "…"} />
            <Row k="MCP server (business · control · replay)" v={<Up ok={s.mcp === "ok"} />} />
            <Row k="Monitored agent model" v={s.models.agent} />
            <Row k="Investigator model" v={s.models.investigator} />
          </div>
          {health.error && <p className="px-4 pb-3 text-xs text-danger">{health.error.message}</p>}
        </Card>

        <Card title="Demo data" action={s.demoMode ? <Badge tone="warning">DEMO_MODE</Badge> : <Badge>off</Badge>}>
          <p className="px-4 pt-3 text-xs text-muted text-pretty">
            Wipes every run, incident, replay, approval and audit event, then re-seeds the synthetic workspace: refund-agent on v1, both tools allowed.
          </p>
          <div className="px-4 py-3">
            <Button variant="danger" onClick={reset} busy={busy} disabled={!s.demoMode}>Reset demo</Button>
            {!s.demoMode && <p className="mt-2 text-[11px] text-subtle">Reset is refused unless the API runs with DEMO_MODE=true.</p>}
          </div>
        </Card>
      </div>

      <h2 className="mt-8 mb-3 text-sm font-medium">Drift detector</h2>
      <div className="grid gap-6 lg:grid-cols-2">
        {s.baselines.map((b) => {
          const t = b.thresholdsJson;
          return (
            <Card key={b.id} title={<span>{b.agent.name} · baseline from <span className="font-mono">{b.configVersion.versionLabel}</span></span>} action={<span className="text-[11px] text-subtle">since {fmtDate(b.validFrom)}{b.isSeeded && " · seeded"}</span>}>
              <div className="divide-y divide-border">
                <Row k="Baseline refund rate" v={pct(b.refundRateBaseline)} />
                <Row k="Baseline escalation rate" v={pct(b.escalationRateBaseline)} />
                <Row k="Minimum sample for rate signals" v={`${b.minSampleSize} decisions`} />
                {t.policyIneligibleRefund && <Row k="POLICY_INELIGIBLE_REFUND fires at" v={`${t.policyIneligibleRefund.minCount} refund (any sample size)`} />}
                {t.refundRateSpike && <Row k="REFUND_RATE_SPIKE" v={`+${pct(t.refundRateSpike.relativeLift)} and +${pct(t.refundRateSpike.absoluteDelta)} pts · HIGH at +${pct(t.refundRateSpike.highRelativeLift)}`} />}
                {t.escalationRateDrop && <Row k="ESCALATION_RATE_DROP" v={`−${pct(t.escalationRateDrop.relativeDrop)} and −${pct(t.escalationRateDrop.absoluteDelta)} pts`} />}
                {t.writeToolAnomaly && <Row k="WRITE_TOOL_ANOMALY (not active yet)" v={`>${t.writeToolAnomaly.maxRetriesPerExecution} retries/run`} />}
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
