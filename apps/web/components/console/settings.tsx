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
};
type Settings = {
  demoMode: boolean; mcp: string; models: { agent: string; investigator: string };
  baselines: {
    id: string; windowSpec: string; minSampleSize: number; refundRateBaseline: number; escalationRateBaseline: number; isSeeded: boolean; validFrom: string;
    thresholdsJson: Thresholds; agent: { name: string }; configVersion: { versionLabel: string };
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
      <PageHeader title="Settings" meta={<span>Read-only. Thresholds come from the seeded baseline; secrets stay on the server.</span>} />
      <ErrorNote error={err} />
      <Lead>
        {!h ? "Checking the services…" : down.length
          ? `${down.join(" and ")} ${down.length === 1 ? "is" : "are"} down, so new cases and investigations will fail until ${down.length === 1 ? "it is" : "they are"} back.`
          : `Every service is up. The agent runs on ${s.models.agent} and the investigator on ${s.models.investigator}.`}
      </Lead>
      <div className="grid gap-6 lg:grid-cols-2">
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

      <h2 className="mt-12 mb-4 text-title font-medium">When the drift detector fires</h2>
      <div className="grid gap-6 lg:grid-cols-2">
        {s.baselines.map((b) => {
          const t = b.thresholdsJson;
          return (
            <Card key={b.id} title={<span>{b.agent.name}, baseline from <span className="font-mono">{b.configVersion.versionLabel}</span></span>} action={<span className="text-label text-subtle">since {fmtDate(b.validFrom)}{b.isSeeded && ", seeded"}</span>}>
              <div className="divide-y divide-border">
                <Row k="Baseline refund rate" v={pct(b.refundRateBaseline)} />
                <Row k="Baseline escalation rate" v={pct(b.escalationRateBaseline)} />
                <Row k="Minimum sample for rate signals" v={`${b.minSampleSize} decisions`} />
                {t.policyIneligibleRefund && <Row k="Refunds the policy forbids" v={`${t.policyIneligibleRefund.minCount} refund (any sample size)`} />}
                {t.refundRateSpike && <Row k="Refund rate jumps" v={`+${pct(t.refundRateSpike.relativeLift)} and +${pct(t.refundRateSpike.absoluteDelta)} pts; HIGH at +${pct(t.refundRateSpike.highRelativeLift)}`} />}
                {t.escalationRateDrop && <Row k="Fewer cases sent to a human" v={`−${pct(t.escalationRateDrop.relativeDrop)} and −${pct(t.escalationRateDrop.absoluteDelta)} pts`} />}
                {t.writeToolAnomaly && <Row k="A write tool is called too often (not active yet)" v={`>${t.writeToolAnomaly.maxRetriesPerExecution} retries/run`} />}
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
