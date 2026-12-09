"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { api, fmtDate, fmtTime, money, usePoll } from "@/lib/api";
import { ApprovalPanel, ApprovalRow, type Approval } from "./approval-panel";
import { Badge, Button, Card, ErrorNote, Loading, PageHeader, Status } from "./ui";

type Finding = { status: string; findings: string[]; evidenceRefs: string[]; missingEvidence: string[]; limitations: string[] };
type Report = {
  status: string; summary: string;
  facts: { statement: string; evidenceRefs: string[] }[];
  hypotheses: { statement: string; confidence: number; supportingEvidenceRefs: string[]; limitations: string[] }[];
  missingEvidence: string[];
  recommendedAction?: { action: string; toolName?: string; reason: string };
};
type Step = { id: string; specialistRole: string; status: string; attemptCount: number; outputJson: Finding | null; startedAt: string | null; completedAt: string | null };
type Investigation = { id: string; status: string; currentStage: string | null; errorCode: string | null; errorMessage: string | null; startedAt: string; completedAt: string | null; trueforgeSessionId: string | null; reportJson: Report | null; steps: Step[] };
type Data = {
  incident: {
    id: string; triggerSignal: string; severity: string; status: string; sampleSize: number; observedValue: number | null; baselineValue: number | null;
    confidenceNote: string | null; createdAt: string; agent: { id: string; name: string };
    diagnosisJson: { signals: { signal: string; severity: string; detail: string }[]; versionShift: { suspect: { label: string; releaseNotes: string }; previous: { id: string; label: string } | null } } | null;
    investigations: Investigation[]; approvals: Approval[];
    replayCases: { id: string; resultClass: string | null; sourceExecutionId: string; interventionSummary: string; createdAt: string }[];
    blastRadius: { totalExposedCount: number; confirmedIncorrectCount: number; unknownOutcomeCount: number; affectedOrderIds: string[]; exclusionsJson: { refundedIncorrectCents?: number; otherConfigVersionRuns?: number; criteria?: string } }[];
  };
  controls: { toolName: string; state: string; version: number }[];
  suspect: { id: string; versionLabel: string } | null;
  memory: { id: string; summary: string; rootCauseSummary: string; isSeededFixture: boolean }[];
};

const ROLE = { BEHAVIOUR: "Behaviour analyst", CONFIGURATION: "Config investigator", IMPACT: "Impact analyst" } as Record<string, string>;
const ROLE_Q = { BEHAVIOUR: "How did decisions change?", CONFIGURATION: "What changed in the agent?", IMPACT: "Who was affected?" } as Record<string, string>;
const STAGES = ["SPECIALISTS", "REASONING", "AWAITING_APPROVAL", "CONTAINING", "DONE"];

function TraceItem({ state, title, meta, children }: { state: "done" | "active" | "waiting" | "todo" | "failed"; title: string; meta?: ReactNode; children?: ReactNode }) {
  const dot = { done: "border-success bg-success", active: "border-accent bg-accent animate-pulse", waiting: "border-warning bg-warning animate-pulse", todo: "border-border bg-background", failed: "border-danger bg-danger" }[state];
  return (
    <li className="relative pb-7 pl-7 last:pb-0">
      <span className="absolute top-[7px] bottom-0 left-[5px] w-px bg-border" aria-hidden />
      <span className={`absolute top-[3px] left-0 size-[11px] rounded-full border-2 ${dot}`} aria-hidden />
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className={`text-sm font-medium ${state === "todo" ? "text-subtle" : "text-foreground"}`}>{title}</h3>
        {meta && <span className="text-[11px] text-subtle">{meta}</span>}
      </div>
      {children && <div className="mt-2.5">{children}</div>}
    </li>
  );
}

function SpecialistCard({ step }: { step: Step }) {
  const out = step.outputJson;
  return (
    <div className="rounded-md border border-border bg-background p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-foreground">{ROLE[step.specialistRole]}</span>
        <Status value={step.status} />
      </div>
      <p className="mt-0.5 text-[11px] text-subtle">{ROLE_Q[step.specialistRole]}{step.attemptCount > 1 && ` · retried (${step.attemptCount} attempts)`}</p>
      {out && (
        <ul className="mt-2.5 flex flex-col gap-1.5 text-xs text-muted">
          {out.findings.slice(0, 5).map((f) => <li key={f} className={`text-pretty ${f.startsWith("Added prompt line") ? "rounded bg-danger/10 px-1.5 py-1 font-mono text-[11px] text-danger" : ""}`}>{f}</li>)}
          {out.missingEvidence.map((m) => <li key={m} className="text-warning">Missing: {m}</li>)}
        </ul>
      )}
    </div>
  );
}

export function IncidentView() {
  const { id } = useParams<{ id: string }>();
  const { data, error, reload } = usePoll<Data>(`/api/incidents/${id}`, 2500);
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<Error | null>(null);
  if (!data) return error ? <ErrorNote error={error} /> : <Loading />;

  const { incident, controls, suspect, memory } = data;
  const inv = incident.investigations[0];
  const report = inv?.reportJson;
  const pending = incident.approvals.filter((a) => a.status === "PENDING");
  const blast = incident.blastRadius[0];
  const previous = incident.diagnosisJson?.versionShift.previous;
  const stageIdx = inv ? STAGES.indexOf(inv.currentStage ?? "SPECIALISTS") : -1;
  const containment = incident.approvals.find((a) => a.actionType === "QUARANTINE_TOOL");
  const frozen = controls.filter((c) => c.state === "BLOCK");
  const labelFor = (a: Approval) => (a.actionType === "SWITCH_CONFIG_VERSION" && a.payloadJson.targetConfigVersionId === previous?.id ? previous?.label : undefined);

  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setActionError(null);
    try { await fn(); await reload(); } catch (err) { setActionError(err as Error); } finally { setBusy(null); }
  };
  const investigate = () => act("investigate", () => api(`/api/incidents/${id}/investigations`, { method: "POST" }));
  const replay = () => act("replay", async () => {
    const { replayId } = await api<{ replayId: string }>(`/api/incidents/${id}/replays`, { body: { trials: 3 } });
    router.push(`/app/replays/${replayId}`);
  });
  const propose = (body: unknown) => act("propose", () => api(`/api/incidents/${id}/approvals`, { body }));
  const stepState = (i: number): "done" | "active" | "waiting" | "todo" | "failed" =>
    !inv ? "todo" : inv.status === "FAILED" && stageIdx === i ? "failed" : stageIdx > i || inv.currentStage === "DONE" ? "done" : stageIdx === i ? (i === 2 ? "waiting" : "active") : "todo";

  return (
    <>
      <PageHeader
        eyebrow={<Link href="/app/incidents" className="hover:text-foreground">Incidents</Link>}
        title={<span className="flex flex-wrap items-center gap-3">{incident.agent.name} is issuing refunds the policy forbids <Status value={incident.status} /></span>}
        meta={<>
          <Status value={incident.severity} />
          <span className="font-mono">{incident.triggerSignal}</span>
          <span>·</span><span>opened {fmtDate(incident.createdAt)}</span>
          {suspect && <><span>·</span><span>suspect <span className="font-mono text-foreground">{suspect.versionLabel}</span></span></>}
        </>}
        actions={<>
          <Button onClick={replay} busy={busy === "replay"}>Replay a wrong decision</Button>
          {(!inv || inv.status === "FAILED") && <Button variant="primary" onClick={investigate} busy={busy === "investigate"}>{inv ? "Investigate again" : "Investigate"}</Button>}
        </>}
      />
      <ErrorNote error={actionError} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex flex-col gap-6">
          {pending.map((a) => <ApprovalPanel key={a.id} approval={a} versionLabel={labelFor(a)} onDecided={reload} />)}

          {report && (
            <Card title={<span className="flex items-center gap-2">Incident report <Status value={report.status} /></span>} action={<span className="text-[11px] text-subtle">{inv?.errorCode === "MODEL_FALLBACK" ? "built from specialist evidence (model unavailable)" : "written by the investigator, checked against the schema"}</span>}>
              <div className="px-4 py-4">
                <p className="text-[15px] leading-relaxed text-foreground text-pretty">{report.summary}</p>
                <div className="mt-5 grid gap-5 md:grid-cols-2">
                  <div>
                    <h4 className="mb-2 text-xs text-subtle">Likely cause</h4>
                    {report.hypotheses.slice(0, 2).map((h) => (
                      <div key={h.statement} className="mb-3">
                        <p className="text-sm text-foreground text-pretty">{h.statement}</p>
                        <div className="mt-1.5 flex items-center gap-2">
                          <div className="h-1 w-24 overflow-hidden rounded-full bg-border"><div className="h-full bg-accent" style={{ width: `${h.confidence * 100}%` }} /></div>
                          <span className="font-mono text-[11px] text-muted">{Math.round(h.confidence * 100)}% evidential support</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div>
                    <h4 className="mb-2 text-xs text-subtle">What to do</h4>
                    <ul className="flex flex-col gap-2 text-sm">
                      <li className="flex gap-2">{frozen.length ? <Badge tone="success">done</Badge> : <Badge tone="warning">needs you</Badge>}<span className="text-muted">Freeze issue_refund so no more bad refunds go out.</span></li>
                      <li className="flex gap-2"><Badge>next</Badge><span className="text-muted">Roll the agent back to {previous?.label ?? "the previous version"} and fix the prompt line.</span></li>
                      <li className="flex gap-2"><Badge>next</Badge><span className="text-muted">Review the {blast?.affectedOrderIds.length ?? "affected"} refunded order(s) with finance.</span></li>
                    </ul>
                  </div>
                </div>
                {report.facts.length > 0 && (
                  <details className="mt-4 border-t border-border pt-3">
                    <summary className="cursor-pointer text-xs text-muted hover:text-foreground">Facts ({report.facts.length}) and missing evidence ({report.missingEvidence.length})</summary>
                    <ul className="mt-2 flex flex-col gap-1 text-xs text-muted">
                      {report.facts.map((f) => <li key={f.statement}>• {f.statement}</li>)}
                      {report.missingEvidence.map((m) => <li key={m} className="text-warning">• Missing: {m}</li>)}
                    </ul>
                  </details>
                )}
              </div>
            </Card>
          )}

          <Card title="Investigation trace" action={inv && <span className="flex items-center gap-2 text-[11px] text-subtle">started {fmtTime(inv.startedAt)} <Status value={inv.status} /></span>}>
            <ol className="px-5 py-5">
              <TraceItem state="done" title="Drift detected" meta={fmtTime(incident.createdAt)}>
                <ul className="flex flex-col gap-1 text-xs text-muted">
                  {incident.diagnosisJson?.signals.map((s) => <li key={s.signal}><span className="font-mono text-foreground">{s.signal}</span> · {s.detail}</li>)}
                </ul>
                {incident.confidenceNote && <p className="mt-1.5 text-[11px] text-subtle">{incident.confidenceNote}</p>}
              </TraceItem>

              <TraceItem state={stepState(0)} title="Three specialists gather evidence in parallel" meta={inv ? "read-only · each retried once, failures reported as missing evidence" : "starts when you investigate"}>
                {inv && <div className="grid gap-2 md:grid-cols-3">{inv.steps.map((s) => <SpecialistCard key={s.id} step={s} />)}</div>}
              </TraceItem>

              <TraceItem state={stepState(1)} title="Investigator weighs the evidence" meta="gpt-oss-120b on TrueForge">
                {inv && stageIdx >= 1 && (
                  <div className="text-xs text-muted">
                    {memory.length > 0 && (
                      <p className="mb-1.5">Recalled {memory.length} past incident{memory.length > 1 ? "s" : ""}: <span className="text-foreground">“{memory[0].rootCauseSummary}”</span></p>
                    )}
                    {inv.trueforgeSessionId ? <p className="font-mono text-[11px] text-subtle">session {inv.trueforgeSessionId.slice(0, 18)}…</p> : inv.errorCode === "MODEL_FALLBACK" ? <p className="text-warning">Model unavailable. RogueLens finished from the specialists’ evidence instead.</p> : null}
                  </div>
                )}
              </TraceItem>

              <TraceItem state={stepState(2)} title="Paused for human approval" meta="TrueForge Tool Approval">
                {containment && <ApprovalRow approval={containment} />}
              </TraceItem>

              <TraceItem state={frozen.length ? "done" : stepState(3)} title="Containment applied" meta={frozen.length ? "guard enforces it on every call" : undefined}>
                {frozen.length > 0 && <p className="text-xs text-muted"><span className="font-mono text-danger">{frozen.map((f) => f.toolName).join(", ")}</span> set to BLOCK (control v{frozen[0].version}). The agent still runs; its refunds are refused.</p>}
              </TraceItem>

              <TraceItem state={inv?.currentStage === "DONE" ? "done" : "todo"} title="Report ready" meta={inv?.completedAt ? fmtTime(inv.completedAt) : undefined} />
            </ol>
          </Card>

          <Card
            title="Counterfactual replay"
            action={<Button onClick={replay} busy={busy === "replay"}>Replay a wrong decision</Button>}
          >
            <p className="px-4 pt-3 text-xs text-muted text-pretty">
              Re-runs the latest wrong decision on its frozen inputs, once under {previous?.label ?? "the previous version"} and once under {suspect?.versionLabel ?? "the suspect"}, three times each.
              Only read tools exist in the replay, answered from the snapshot, so nothing is refunded.
            </p>
            {incident.replayCases.length > 0 ? (
              <ul className="mt-2 divide-y divide-border border-t border-border">
                {incident.replayCases.map((r) => (
                  <li key={r.id}>
                    <Link href={`/app/replays/${r.id}`} className="flex items-center gap-3 px-4 py-2.5 text-xs hover:bg-surface-elevated">
                      {r.resultClass ? <Status value={r.resultClass} /> : <Status value="RUNNING" />}
                      <span className="truncate text-muted">{r.interventionSummary}</span>
                      <span className="ml-auto shrink-0 text-subtle">{fmtTime(r.createdAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <div className="h-3" />}
          </Card>
        </div>

        <aside className="flex flex-col gap-6">
          <Card title="Blast radius">
            {blast ? (
              <div className="divide-y divide-border">
                <div className="grid grid-cols-2 divide-x divide-border">
                  <div className="px-4 py-3"><div className="text-[11px] text-muted">Runs on {suspect?.versionLabel}</div><div className="font-mono text-xl tabular-nums">{blast.totalExposedCount}</div></div>
                  <div className="px-4 py-3"><div className="text-[11px] text-muted">Confirmed wrong</div><div className="font-mono text-xl text-danger tabular-nums">{blast.confirmedIncorrectCount}</div></div>
                </div>
                <div className="px-4 py-3 text-xs text-muted">
                  <div className="flex justify-between"><span>Refunded in error</span><span className="font-mono text-danger">{money(blast.exclusionsJson.refundedIncorrectCents ?? 0)}</span></div>
                  <div className="mt-1 flex justify-between"><span>No outcome yet</span><span className="font-mono">{blast.unknownOutcomeCount}</span></div>
                  <div className="mt-1 flex justify-between"><span>Other versions excluded</span><span className="font-mono">{blast.exclusionsJson.otherConfigVersionRuns ?? 0}</span></div>
                  {blast.affectedOrderIds.length > 0 && <p className="mt-2 font-mono text-[11px] text-subtle">{blast.affectedOrderIds.join(" · ")}</p>}
                </div>
              </div>
            ) : <p className="px-4 py-4 text-xs text-muted">Computed by the impact analyst during the investigation.</p>}
          </Card>

          <Card title="Tool controls">
            <ul className="divide-y divide-border">
              {controls.map((c) => (
                <li key={c.toolName} className="flex items-center justify-between px-4 py-2.5 text-xs">
                  <span className="font-mono">{c.toolName}</span>
                  <span className="flex items-center gap-2"><span className="font-mono text-[11px] text-subtle">v{c.version}</span><Status value={c.state} /></span>
                </li>
              ))}
            </ul>
            {(frozen.length > 0 || previous) && !pending.length && (
              <div className="flex flex-col gap-2 border-t border-border px-4 py-3">
                <p className="text-[11px] text-subtle">These changes are irreversible, so each one asks for approval first.</p>
                {previous && suspect && incident.status !== "RESOLVED" && (
                  <Button onClick={() => propose({ actionType: "SWITCH_CONFIG_VERSION", targetConfigVersionId: previous.id, reason: `Roll back ${suspect.versionLabel}: its prompt skips the refund policy check.` })} busy={busy === "propose"}>
                    Request rollback to {previous.label}
                  </Button>
                )}
                {frozen.map((f) => (
                  <Button key={f.toolName} variant="ghost" onClick={() => propose({ actionType: "RESTORE_TOOL", toolName: f.toolName, reason: "Fix is in place; restore refunds." })} busy={busy === "propose"}>
                    Request unfreeze of {f.toolName}
                  </Button>
                ))}
              </div>
            )}
          </Card>

          {incident.approvals.length > 0 && (
            <Card title="Approvals on this incident">
              <div className="divide-y divide-border">{incident.approvals.map((a) => <ApprovalRow key={a.id} approval={a} versionLabel={labelFor(a)} />)}</div>
            </Card>
          )}
        </aside>
      </div>
    </>
  );
}
