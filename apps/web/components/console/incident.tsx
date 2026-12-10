"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { api, fmtDate, fmtDuration, fmtTime, money, moneyWhole, usePoll } from "@/lib/api";
import { ApprovalPanel, ApprovalRow, type Approval } from "./approval-panel";
import { Badge, Button, Card, ErrorNote, Lead, Loading, PageHeader, Status } from "./ui";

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
  outcome: Outcome;
  live: boolean;
};
type Outcome = { firstBadAt: string | null; detectedAt: string; containedAt: string | null; refundedInErrorCents: number | null; blockedAttempts: number; blockedCents: number };

/** What RogueLens has done on this incident so far, as figures. Each appears only once its data exists. */
function OutcomeFigures({ o }: { o: Outcome }) {
  const ms = (a: string, b: string) => new Date(b).getTime() - new Date(a).getTime();
  const items: { figure: string; words: string }[] = [];
  if (o.firstBadAt) items.push({ figure: fmtDuration(ms(o.firstBadAt, o.detectedAt)), words: "from the first bad refund to the incident" });
  if (o.containedAt) items.push({ figure: fmtDuration(ms(o.detectedAt, o.containedAt)), words: "from the incident to the freeze, your approval included" });
  if (o.refundedInErrorCents) items.push({ figure: moneyWhole(o.refundedInErrorCents), words: "refunded in error before the freeze" });
  if (o.containedAt) items.push({ figure: o.blockedAttempts ? moneyWhole(o.blockedCents) : "0", words: o.blockedAttempts ? `stopped: ${o.blockedAttempts} ${o.blockedAttempts === 1 ? "refund" : "refunds"} refused since the freeze` : "refunds attempted since the freeze" });
  if (!items.length) return null;
  return (
    <dl className="-mt-4 mb-10 grid max-w-4xl grid-cols-2 gap-x-10 gap-y-5 md:grid-cols-4" aria-label="Outcome so far">
      {items.map((i) => (
        // dt (the words) comes first for screen readers; flex-col-reverse puts the figure on top visually.
        <div key={i.words} className="flex min-w-0 flex-col-reverse gap-1">
          <dt className="text-label text-muted text-pretty">{i.words}</dt>
          <dd className="text-title font-medium tabular-nums text-foreground">{i.figure}</dd>
        </div>
      ))}
    </dl>
  );
}

const ROLE = { BEHAVIOUR: "Behaviour analyst", CONFIGURATION: "Config investigator", IMPACT: "Impact analyst" } as Record<string, string>;
const ROLE_Q = { BEHAVIOUR: "How did decisions change?", CONFIGURATION: "What changed in the agent?", IMPACT: "Who was affected?" } as Record<string, string>;
const STAGES = ["SPECIALISTS", "REASONING", "AWAITING_APPROVAL", "CONTAINING", "DONE"];
const STAGE_WORDS: Record<string, string> = {
  SPECIALISTS: "three specialists are gathering evidence", REASONING: "the investigator is weighing the evidence",
  AWAITING_APPROVAL: "it is waiting for your approval", CONTAINING: "it is applying the approved freeze",
};

function TraceItem({ state, title, meta, children }: { state: "done" | "active" | "waiting" | "todo" | "failed"; title: string; meta?: ReactNode; children?: ReactNode }) {
  const dot = { done: "border-muted bg-muted", active: "border-accent bg-accent animate-pulse motion-reduce:animate-none", waiting: "border-accent bg-background", todo: "border-border bg-background", failed: "border-danger bg-danger" }[state];
  return (
    <li className="relative pb-7 pl-7 last:pb-0">
      <span className="absolute top-[7px] bottom-0 left-[5px] w-px bg-border" aria-hidden />
      <span className={`absolute top-[3px] left-0 size-[11px] rounded-full border-2 ${dot}`} aria-hidden />
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className={`text-sm font-medium ${state === "todo" ? "text-subtle" : "text-foreground"}`}>{title}</h3>
        {meta && <span className="text-label text-subtle">{meta}</span>}
      </div>
      {children && <div className="mt-2.5">{children}</div>}
    </li>
  );
}

/** Ticks once a second while `on`, so running stages show time passing; idle otherwise. */
function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}
const t = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : null);
/** "took 4 s" once a stage ended, "8 s so far" while it runs, nothing before it starts. */
function span(start: number | null, end: number | null, now: number) {
  if (start == null) return null;
  return end != null ? `took ${fmtDuration(end - start)}` : `${fmtDuration(now - start)} so far`;
}

function SpecialistCard({ step, now }: { step: Step; now: number }) {
  const out = step.outputJson;
  const took = span(t(step.startedAt), t(step.completedAt), now);
  return (
    <div className="min-w-0 py-1 md:border-l md:border-border md:pl-4 md:first:border-l-0 md:first:pl-0">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-foreground">{ROLE[step.specialistRole]}</span>
        <Status value={step.status} />
      </div>
      <p className="mt-0.5 text-label text-subtle">{ROLE_Q[step.specialistRole]}{step.attemptCount > 1 && `, retried (${step.attemptCount} attempts)`}{took && <span className="tabular-nums">, {took}</span>}</p>
      {out && (
        <ul className="mt-2.5 flex flex-col gap-1.5 text-xs text-muted">
          {out.findings.slice(0, 5).map((f) => <li key={f} className={`text-pretty ${f.startsWith("Added prompt line") ? "border-l-2 border-danger pl-2 font-mono text-label text-foreground" : ""}`}>{f}</li>)}
          {out.missingEvidence.map((m) => <li key={m} className="text-muted">Missing: {m}</li>)}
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
  const running = data?.incident.investigations[0]?.status === "RUNNING";
  const now = useNow(running);
  if (!data) return error ? <ErrorNote error={error} /> : <Loading />;

  const { incident, controls, suspect, memory, outcome, live } = data;
  const inv = incident.investigations[0];
  const report = inv?.reportJson;
  const pending = incident.approvals.filter((a) => a.status === "PENDING");
  const blast = incident.blastRadius[0];
  const previous = incident.diagnosisJson?.versionShift.previous;
  const stageIdx = inv ? STAGES.indexOf(inv.currentStage ?? "SPECIALISTS") : -1;
  const containment = incident.approvals.find((a) => a.actionType === "QUARANTINE_TOOL");
  const frozen = controls.filter((c) => c.state === "BLOCK");
  const replayRunning = incident.replayCases.some((r) => !r.resultClass);
  const rolledBack = incident.approvals.some((a) => a.actionType === "SWITCH_CONFIG_VERSION" && a.status === "EXECUTED");
  const resolved = incident.status === "RESOLVED";
  const who = suspect?.versionLabel ?? "the new version";
  // observedValue counts the bad refunds only for this signal; for the others it is a rate or a call count.
  const wrong = blast?.confirmedIncorrectCount || (incident.triggerSignal === "POLICY_INELIGIBLE_REFUND" ? incident.observedValue : null);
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
  const propose = (body: { actionType: string; toolName?: string; targetConfigVersionId?: string; reason: string }) => act(body.actionType === "RESTORE_TOOL" ? `propose-${body.toolName}` : "propose-rollback", () => api(`/api/incidents/${id}/approvals`, { body }));
  const rollbackButton = previous && suspect && !rolledBack && !resolved && (
    <Button variant="primary" onClick={() => propose({ actionType: "SWITCH_CONFIG_VERSION", targetConfigVersionId: previous.id, reason: `Roll back ${suspect.versionLabel}: its prompt skips the refund policy check.` })} busy={busy === "propose-rollback"} disabled={!!busy}>
      Request rollback to {previous.label}
    </Button>
  );
  const unfreezeButtons = (variant: "primary" | "ghost") => frozen.map((f) => (
    <Button key={f.toolName} variant={variant} onClick={() => propose({ actionType: "RESTORE_TOOL", toolName: f.toolName, reason: "Fix is in place; restore refunds." })} busy={busy === `propose-${f.toolName}`} disabled={!!busy}>
      Request unfreeze of {f.toolName}
    </Button>
  ));
  const investigateButton = (label: string) => <Button variant="primary" onClick={investigate} busy={busy === "investigate"}>{label}</Button>;
  // One sentence for where the incident stands, and the single next step, most urgent first.
  const lead: { text: string; action?: ReactNode } = resolved
    ? { text: `Resolved. ${who} was rolled back${frozen.length ? ` and ${frozen.map((f) => f.toolName).join(", ")} is still frozen` : " and refunds are allowed again"}.` }
    : pending.length
      ? { text: "The investigation is paused on your approval below. Nothing changes until you decide." }
      : !inv
        ? { text: `${wrong ? `${who} made ${wrong} ${wrong === 1 ? "refund" : "refunds"} the policy forbids` : `${who} is behaving unlike its baseline`}. Investigate to find the cause and contain it.`, action: investigateButton("Investigate") }
        : inv.status === "FAILED"
          ? { text: `The investigation stopped${inv.errorMessage ? `: ${inv.errorMessage}` : "."} Run it again.`, action: investigateButton("Investigate again") }
          : inv.currentStage && STAGE_WORDS[inv.currentStage]
            ? { text: `RogueLens is investigating: ${STAGE_WORDS[inv.currentStage]}.` }
            : frozen.length && !rolledBack
              ? { text: `${frozen.map((f) => f.toolName).join(", ")} is frozen, so ${who}’s refunds are refused. Next, roll the agent back${previous ? ` to ${previous.label}` : ""}.`, action: <>{rollbackButton}{unfreezeButtons(rollbackButton ? "ghost" : "primary")}</> }
              : frozen.length && rolledBack
                ? { text: `Rolled back to ${previous?.label ?? "the previous version"}. Unfreeze ${frozen.map((f) => f.toolName).join(", ")} once you trust the fix.`, action: unfreezeButtons("primary") }
                : { text: report?.summary ?? "The investigation finished.", action: rollbackButton };
  // Stage timings from stored timestamps; a stage still running shows its elapsed time, ticking.
  const timing = (start: number | null, end: number | null) => (end != null || running ? span(start, end, now) : null);
  const stepsDone = !!inv && inv.steps.length > 0 && inv.steps.every((st) => st.completedAt);
  const specEnd = stepsDone ? Math.max(...inv!.steps.map((st) => t(st.completedAt)!)) : null;
  const reasonEnd = t(containment?.createdAt) ?? (inv?.currentStage === "DONE" ? t(inv.completedAt) : null);
  const withTime = (time: string | null, text: string) => (time ? `${time}, ${text}` : text);
  const stepState = (i: number): "done" | "active" | "waiting" | "todo" | "failed" =>
    !inv ? "todo" : inv.status === "FAILED" && stageIdx === i ? "failed" : stageIdx > i || inv.currentStage === "DONE" ? "done" : stageIdx === i ? (i === 2 ? "waiting" : "active") : "todo";

  return (
    <>
      <PageHeader
        crumbs={<Link href="/app/incidents" className="hover:text-foreground">Incidents</Link>}
        title={`${incident.agent.name} ${resolved ? "issued" : "is issuing"} refunds the policy forbids`}
        meta={<>
          <Status value={incident.status} />
          <Status value={incident.severity} />
          <span className="font-mono">{incident.triggerSignal}</span>
          <span>Opened {fmtDate(incident.createdAt)}</span>
          {suspect && <><span>Suspect <span className="font-mono text-foreground">{suspect.versionLabel}</span></span></>}
        </>}
        actions={live && <>
          <Button onClick={replay} busy={busy === "replay"} disabled={replayRunning} title={replayRunning ? "A replay is still running; open it below." : undefined}>
            {replayRunning ? "Replay running…" : "Replay a wrong decision"}
          </Button>
        </>}
      />
      <ErrorNote error={actionError} />
      <Lead actions={lead.action}>{lead.text}</Lead>
      <OutcomeFigures o={outcome} />

      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex flex-col gap-8">
          {pending.map((a) => <ApprovalPanel key={a.id} approval={a} versionLabel={labelFor(a)} onDecided={reload} />)}

          {report && (
            <Card title={<span className="flex items-center gap-2">Incident report <Status value={report.status} /></span>} action={<span className="text-label text-subtle">{inv?.errorCode === "MODEL_FALLBACK" ? "built from specialist evidence (model unavailable)" : "written by the investigator, checked against the schema"}</span>}>
              <div className="px-4 py-4">
                <p className="text-title leading-relaxed text-foreground text-pretty">{report.summary}</p>
                <div className="mt-5 grid gap-5 md:grid-cols-2">
                  <div>
                    <h4 className="mb-2 text-xs text-subtle">Likely cause</h4>
                    {report.hypotheses.slice(0, 2).map((h) => (
                      <div key={h.statement} className="mb-3">
                        <p className="text-sm text-foreground text-pretty">{h.statement}</p>
                        <div className="mt-1.5 flex items-center gap-2">
                          <div className="h-1 w-24 overflow-hidden rounded-full bg-border"><div className="h-full bg-muted" style={{ width: `${h.confidence * 100}%` }} /></div>
                          <span className="text-label text-muted tabular-nums">{Math.round(h.confidence * 100)}% evidential support</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div>
                    <h4 className="mb-2 text-xs text-subtle">What to do</h4>
                    <ul className="flex flex-col gap-2 text-sm">
                      <li className="flex gap-2">{frozen.length ? <Badge>Done</Badge> : <Badge tone="accent">Needs you</Badge>}<span className="text-muted">Freeze issue_refund so no more bad refunds go out.</span></li>
                      <li className="flex gap-2"><Badge>Next</Badge><span className="text-muted">Roll the agent back to {previous?.label ?? "the previous version"} and fix the prompt line.</span></li>
                      <li className="flex gap-2"><Badge>Next</Badge><span className="text-muted">Review the {blast?.affectedOrderIds.length ?? "affected"} refunded order(s) with finance.</span></li>
                    </ul>
                  </div>
                </div>
                {report.facts.length > 0 && (
                  <details className="mt-4 border-t border-border pt-3">
                    <summary className="cursor-pointer text-xs text-muted hover:text-foreground">Facts ({report.facts.length}) and missing evidence ({report.missingEvidence.length})</summary>
                    <ul className="mt-2 flex flex-col gap-1 text-xs text-muted">
                      {report.facts.map((f) => <li key={f.statement}>• {f.statement}</li>)}
                      {report.missingEvidence.map((m) => <li key={m} className="text-muted">• Missing: {m}</li>)}
                    </ul>
                  </details>
                )}
              </div>
            </Card>
          )}

          <Card title="Investigation trace" action={inv && <span className="flex items-center gap-2 text-label text-subtle">started {fmtTime(inv.startedAt)} <Status value={inv.status} /></span>}>
            <ol className="px-5 py-5">
              <TraceItem state="done" title="Drift detected" meta={fmtTime(incident.createdAt)}>
                <ul className="flex flex-col gap-1 text-xs text-muted">
                  {incident.diagnosisJson?.signals.map((s) => <li key={s.signal}><span className="font-mono text-foreground">{s.signal}</span>: {s.detail}</li>)}
                </ul>
                {incident.confidenceNote && <p className="mt-1.5 text-label text-subtle">{incident.confidenceNote}</p>}
              </TraceItem>

              {!live && !inv ? (
                <TraceItem state="done" title="Contained and rolled back (recorded history)" meta="synthetic record; this agent has no live runs">
                  <div className="-mx-4 divide-y divide-border">{[...incident.approvals].reverse().map((a) => <ApprovalRow key={a.id} approval={a} versionLabel={labelFor(a)} />)}</div>
                </TraceItem>
              ) : <>
              <TraceItem state={stepState(0)} title="Three specialists gather evidence in parallel" meta={inv ? withTime(timing(t(inv.startedAt), specEnd), "read-only, each retried once; a failure is reported as missing evidence") : "starts when you investigate"}>
                {inv && <div className="grid gap-4 md:grid-cols-3">{inv.steps.map((s) => <SpecialistCard key={s.id} step={s} now={now} />)}</div>}
              </TraceItem>

              <TraceItem state={stepState(1)} title="Investigator weighs the evidence" meta={withTime(specEnd != null ? timing(specEnd, reasonEnd) : null, "gpt-oss-120b on TrueForge")}>
                {inv && stageIdx >= 1 && (
                  <div className="text-xs text-muted">
                    {memory.length > 0 && (
                      <p className="mb-1.5">Recalled {memory.length} past incident{memory.length > 1 ? "s" : ""}: <span className="text-foreground">“{memory[0].rootCauseSummary}”</span></p>
                    )}
                    {inv.trueforgeSessionId ? <p className="font-mono text-label text-subtle">session {inv.trueforgeSessionId.slice(0, 18)}…</p> : inv.errorCode === "MODEL_FALLBACK" ? <p className="text-muted">Model unavailable. RogueLens finished from the specialists’ evidence instead.</p> : null}
                  </div>
                )}
              </TraceItem>

              <TraceItem state={stepState(2)} title="Paused for human approval" meta={withTime(containment ? timing(t(containment.createdAt), t(containment.decidedAt)) : null, "TrueForge Tool Approval")}>
                {containment && <ApprovalRow approval={containment} />}
              </TraceItem>

              <TraceItem state={frozen.length ? "done" : stepState(3)} title="Containment applied" meta={frozen.length ? withTime(containment?.decidedAt && containment.executedAt ? `applied in ${fmtDuration(t(containment.executedAt)! - t(containment.decidedAt)!)}` : null, "the guard enforces it on every call") : undefined}>
                {frozen.length > 0 && <p className="text-xs text-muted"><span className="font-mono text-danger">{frozen.map((f) => f.toolName).join(", ")}</span> set to BLOCK (control v{frozen[0].version}). The agent still runs; its refunds are refused.</p>}
              </TraceItem>

              <TraceItem state={inv?.currentStage === "DONE" ? "done" : "todo"} title="Report ready" meta={inv?.completedAt ? fmtTime(inv.completedAt) : undefined} />
              </>}
            </ol>
          </Card>

          {live && <Card title="Counterfactual replay">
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
          </Card>}
        </div>

        <aside className="flex flex-col gap-8">
          <Card title="Blast radius">
            {blast ? (
              <div className="px-4 py-3 text-xs text-muted">
                <p className="text-sm text-foreground text-pretty">
                  {blast.confirmedIncorrectCount} of {blast.totalExposedCount} runs on {suspect?.versionLabel} were wrong, refunding <span className="tabular-nums">{money(blast.exclusionsJson.refundedIncorrectCents ?? 0)}</span> in error.
                </p>
                <div className="mt-3 flex justify-between"><span>No outcome yet</span><span className="tabular-nums">{blast.unknownOutcomeCount}</span></div>
                <div className="mt-1 flex justify-between"><span>Other versions excluded</span><span className="tabular-nums">{blast.exclusionsJson.otherConfigVersionRuns ?? 0}</span></div>
                {blast.affectedOrderIds.length > 0 && <p className="mt-2 font-mono text-label text-subtle">{blast.affectedOrderIds.join(", ")}</p>}
              </div>
            ) : <p className="px-4 py-4 text-xs text-muted">Computed by the impact analyst during the investigation.</p>}
          </Card>

          <Card title="Tool controls">
            <ul className="divide-y divide-border">
              {controls.map((c) => (
                <li key={c.toolName} className="flex items-center justify-between px-4 py-2.5 text-xs">
                  <span className="font-mono">{c.toolName}</span>
                  <span className="flex items-center gap-2"><span className="font-mono text-label text-subtle">v{c.version}</span><Status value={c.state} /></span>
                </li>
              ))}
            </ul>
            <p className="border-t border-border px-4 py-2.5 text-label text-subtle">Rollback and unfreeze change the live agent, so each needs an operator’s approval first.</p>
          </Card>

          {live && incident.approvals.length > 0 && (
            <Card title="Approvals on this incident">
              <div className="divide-y divide-border">{incident.approvals.map((a) => <ApprovalRow key={a.id} approval={a} versionLabel={labelFor(a)} />)}</div>
            </Card>
          )}
        </aside>
      </div>
    </>
  );
}
