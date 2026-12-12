"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { api, fmtDate, fmtDuration, fmtTime, money, moneyWhole, usePoll } from "@/lib/api";
import { signalLabel } from "@/lib/labels";
import { ApprovalPanel, ApprovalRow, isWaiting, type Approval } from "./approval-panel";
import { Copy, FileDown } from "lucide-react";
import { Badge, Button, buttonClass, Card, Empty, ErrorNote, Lead, Loading, PageHeader, ResponseTrack, Stat, Stats, Status, Tabs, tabPanel, type TrackState, type TrackStep } from "./ui";

type Finding = { status: string; findings: string[]; evidenceRefs: string[]; missingEvidence: string[]; limitations: string[] };
type Report = {
  status: string; summary: string;
  facts: { statement: string; evidenceRefs: string[] }[];
  hypotheses: { statement: string; confidence?: number; supportingEvidenceRefs: string[]; limitations: string[] }[];
  missingEvidence: string[];
  limitations?: string[];
  origin?: "MODEL" | "RULES_FALLBACK";
  fallbackModel?: string;
  rootCause?: { category: string; status: string; basis: string; ruledOut: string[] };
  recommendedAction?: { action: string; toolName?: string; reason: string };
};
/** The model's confidence is uncalibrated, so it is shown as words, never as a percentage. */
const support = (c?: number) => (c == null ? "Not rated" : c >= 0.75 ? "Strong support" : c >= 0.5 ? "Moderate support" : "Weak support");

type Step = { id: string; specialistRole: string; status: string; attemptCount: number; outputJson: Finding | null; startedAt: string | null; completedAt: string | null };
type Lookup = { id: string; name: string; args: Record<string, unknown>; status: string; rows: number | null };
const LOOKUP: Record<string, string> = {
  get_agent_history: "Read the agent’s recent decisions", get_execution_trace: "Traced one run step by step", get_tool_call_history: "Checked its tool calls",
  get_prompt_versions: "Compared its prompt versions", get_related_incidents: "Looked for similar past incidents",
};
const CAUSE: Record<string, string> = {
  PROMPT_CHANGE: "A prompt change", MODEL_CHANGE: "A model change", MODEL_PARAMETER_CHANGE: "A model settings change", TOOL_CHANGE: "A tool change",
  POLICY_CHANGE: "A policy change", CONTEXT_CHANGE: "A runtime context change", UNKNOWN: "Cause not established",
};
const CAUSE_STATUS: Record<string, string> = { SUPPORTED: "Supported by evidence", POSSIBLE: "Possible", CONTRADICTED: "Evidence against", UNRESOLVED: "Unresolved" };
type Investigation = { id: string; status: string; currentStage: string | null; errorCode: string | null; errorMessage: string | null; startedAt: string; completedAt: string | null; trueforgeSessionId: string | null; reportJson: Report | null; steps: Step[]; toolTraceJson?: Lookup[] };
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
  connected: boolean;
  recovery: { state: "WAITING" | "HEALTHY" | "RECURRED"; since: string; runs: number; bad: number } | null;
};
type Outcome = { firstBadAt: string | null; detectedAt: string; containedAt: string | null; refundedInErrorCents: number | null; blockedAttempts: number; blockedCents: number };

/** What RogueLens has done on this incident so far, as figures. Each appears only once its data exists. */
function OutcomeFigures({ o }: { o: Outcome }) {
  const ms = (a: string, b: string) => new Date(b).getTime() - new Date(a).getTime();
  const items: { figure: string; words: string; tone?: "danger" | "success" }[] = [];
  if (o.firstBadAt) items.push({ figure: fmtDuration(ms(o.firstBadAt, o.detectedAt)), words: "from the first bad refund to the incident" });
  if (o.containedAt) items.push({ figure: fmtDuration(ms(o.detectedAt, o.containedAt)), words: "from the incident to the freeze, your approval included" });
  if (o.refundedInErrorCents) items.push({ figure: moneyWhole(o.refundedInErrorCents), words: "refunded in error before the freeze", tone: "danger" });
  if (o.containedAt) items.push({ figure: o.blockedAttempts ? moneyWhole(o.blockedCents) : "0", words: o.blockedAttempts ? `stopped: ${o.blockedAttempts} ${o.blockedAttempts === 1 ? "refund" : "refunds"} refused since the freeze` : "refunds attempted since the freeze", tone: o.blockedAttempts ? "success" : undefined });
  if (!items.length) return null;
  return (
    <Stats label="Outcome so far">
      {items.map((i) => <Stat key={i.words} label={i.words} value={i.figure} tone={i.tone} />)}
    </Stats>
  );
}

const ROLE = { BEHAVIOUR: "Behaviour analyst", CONFIGURATION: "Config investigator", IMPACT: "Impact analyst" } as Record<string, string>;
const ROLE_Q = { BEHAVIOUR: "How did decisions change?", CONFIGURATION: "What changed in the agent?", IMPACT: "Who was affected?" } as Record<string, string>;
const STAGES = ["SPECIALISTS", "REASONING", "AWAITING_APPROVAL", "CONTAINING", "DONE"];
const STAGE_WORDS: Record<string, string> = {
  SPECIALISTS: "three specialists are gathering evidence", REASONING: "the investigator is weighing the evidence",
  AWAITING_APPROVAL: "it is waiting for your approval", CONTAINING: "it is applying the approved freeze",
};

function TraceItem({ state, title, meta, children }: { state: TrackState; title: string; meta?: ReactNode; children?: ReactNode }) {
  const dot = { done: "border-success bg-success", active: "border-accent bg-accent motion-safe:animate-pulse", waiting: "border-accent bg-surface", todo: "border-border bg-surface", failed: "border-danger bg-danger" }[state];
  return (
    <li className="relative pb-8 pl-8 last:pb-0">
      <span className="absolute top-[9px] bottom-0 left-[6px] w-px bg-border" aria-hidden />
      <span className={`absolute top-1 left-0 size-[13px] rounded-full border-2 ${dot}`} aria-hidden />
      <h3 className={`text-data font-semibold ${state === "todo" ? "text-subtle" : "text-foreground"}`}>{title}</h3>
      {meta && <p className="text-label text-muted">{meta}</p>}
      {children && <div className="mt-3">{children}</div>}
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

/** One specialist's answer, full width so findings read as sentences. */
function SpecialistCard({ step, now }: { step: Step; now: number }) {
  const out = step.outputJson;
  const took = span(t(step.startedAt), t(step.completedAt), now);
  return (
    <Card title={ROLE[step.specialistRole]} action={<Status value={step.status} />}>
      <div className="px-6 py-4">
        <p className="text-label text-muted">{ROLE_Q[step.specialistRole]}{step.attemptCount > 1 && `, retried (${step.attemptCount} attempts)`}{took && <span className="tabular-nums">, {took}</span>}</p>
        {!out ? <p className="mt-3 text-data text-muted">Still working.</p> : (
          <ul className="mt-3 flex flex-col gap-2.5 text-data text-foreground">
            {out.findings.slice(0, 5).map((f) => f.startsWith("Added prompt line")
              ? <li key={f} className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 font-mono text-label leading-relaxed break-words">{f}</li>
              : <li key={f} className="flex gap-3 text-pretty"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-subtle" aria-hidden />{f}</li>)}
            {out.missingEvidence.map((m) => <li key={m} className="text-warning">Missing: {m}</li>)}
          </ul>
        )}
      </div>
    </Card>
  );
}

type TabId = "summary" | "evidence" | "timeline" | "replay" | "controls";

type FixCheck = { id: string; status: string; summary: string | null; candidateLabel: string | null; createdAt: string; casesJson: { status: string }[] };

export function IncidentView() {
  const { id } = useParams<{ id: string }>();
  const { data, error, reload } = usePoll<Data>(`/api/incidents/${id}`, 2500);
  // Provenance of what the report cites. Optional: if the check is unavailable the page simply omits the line.
  const { data: fixChecks, reload: reloadChecks } = usePoll<{ items: FixCheck[] }>(`/api/incidents/${id}/remediation-checks`, 4000);
  const { data: cited } = usePoll<{ checks: { ref: string; status: string }[]; verified: number; changed: number; missing: number }>(`/api/incidents/${id}/evidence`, 30_000);
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<Error | null>(null);
  const [picked, setPicked] = useState<TabId | null>(null);
  const running = data?.incident.investigations[0]?.status === "RUNNING";
  const now = useNow(running);
  if (!data) return error ? <ErrorNote error={error} /> : <Loading />;

  const { incident, controls, suspect, memory, outcome, live, connected, recovery } = data;
  const inv = incident.investigations[0];
  const report = inv?.reportJson;
  const pending = incident.approvals.filter(isWaiting);
  const blast = incident.blastRadius[0];
  const previous = incident.diagnosisJson?.versionShift.previous;
  const stageIdx = inv ? STAGES.indexOf(inv.currentStage ?? "SPECIALISTS") : -1;
  const containment = incident.approvals.find((a) => a.actionType === "QUARANTINE_TOOL");
  const frozen = controls.filter((c) => c.state === "BLOCK");
  // Unclassified for 15+ min means the API restarted mid-replay; it no longer blocks a new one (the API closes it).
  const replayLive = (r: { resultClass: string | null; createdAt: string }) => !r.resultClass && now - Date.parse(r.createdAt) < 15 * 60_000;
  const replayRunning = incident.replayCases.some(replayLive);
  // Same for fix checks: a RUNNING one older than 15 min was lost to a restart; starting a new one closes it.
  const checkStatus = (c: FixCheck) => (c.status === "RUNNING" && now - Date.parse(c.createdAt) >= 15 * 60_000 ? "INTERRUPTED" : c.status);
  const rolledBack = incident.approvals.some((a) => a.actionType === "SWITCH_CONFIG_VERSION" && a.status === "EXECUTED");
  const resolved = incident.status === "RESOLVED";
  const who = suspect?.versionLabel ?? "the new version";
  // observedValue counts the bad refunds only for this signal; for the others it is a rate or a call count.
  const wrong = blast?.confirmedIncorrectCount || (incident.triggerSignal === "POLICY_INELIGIBLE_REFUND" ? incident.observedValue : null);
  // The tool this incident is about; incidents on other agents freeze other tools, so copy never assumes refunds.
  const tool = containment?.toolName ?? frozen[0]?.toolName ?? "the tool";
  const effect = tool === "issue_refund" ? "refunds" : `calls to ${tool}`;
  const askExpired = !!containment && containment.status === "PENDING" && !isWaiting(containment) && !frozen.length;
  const labelFor = (a: Approval) => (a.actionType === "SWITCH_CONFIG_VERSION" && a.payloadJson.targetConfigVersionId === previous?.id ? previous?.label : undefined);

  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setActionError(null);
    try { await fn(); await reload(); } catch (err) { setActionError(err as Error); } finally { setBusy(null); }
  };
  const checkFix = () => act("check-fix", async () => { await api(`/api/incidents/${id}/remediation-checks`, { body: {} }); await reloadChecks(); });
  const investigate = () => act("investigate", () => api(`/api/incidents/${id}/investigations`, { method: "POST" }));
  const replay = () => act("replay", async () => {
    const { replayId } = await api<{ replayId: string }>(`/api/incidents/${id}/replays`, { body: { trials: 3 } });
    router.push(`/app/replays/${replayId}`);
  });
  const propose = (body: { actionType: string; toolName?: string; targetConfigVersionId?: string; reason: string }) => act(body.actionType === "RESTORE_TOOL" ? `propose-${body.toolName}` : "propose-rollback", () => api(`/api/incidents/${id}/approvals`, { body }));
  const rollbackButton = previous && suspect && !rolledBack && !resolved && (
    <Button variant="primary" onClick={() => propose({ actionType: "SWITCH_CONFIG_VERSION", targetConfigVersionId: previous.id, reason: incident.triggerSignal === "POLICY_INELIGIBLE_REFUND" ? `Roll back ${suspect.versionLabel}: its prompt skips the refund policy check.` : `Roll back ${suspect.versionLabel}: the investigation traces the bad decisions to it.` })} busy={busy === "propose-rollback"} disabled={!!busy}>
      Request rollback to {previous.label}
    </Button>
  );
  const unfreezeButtons = (variant: "primary" | "ghost") => frozen.map((f) => (
    <Button key={f.toolName} variant={variant} onClick={() => propose({ actionType: "RESTORE_TOOL", toolName: f.toolName, reason: `Fix is in place; restore ${effect}.` })} busy={busy === `propose-${f.toolName}`} disabled={!!busy}>
      Request unfreeze of {f.toolName}
    </Button>
  ));
  const investigateButton = (label: string) => <Button variant="primary" onClick={investigate} busy={busy === "investigate"}>{label}</Button>;
  // One sentence for where the incident stands, and the single next step, most urgent first.
  const lead: { text: string; action?: ReactNode } = resolved
    ? { text: `Resolved. ${who} was rolled back${frozen.length ? ` and ${frozen.map((f) => f.toolName).join(", ")} is still frozen` : ` and ${effect} are allowed again`}.`, action: frozen.length ? unfreezeButtons("primary") : undefined }
    : pending.length
      ? { text: "The investigation is paused on your approval. Nothing changes until you decide." }
      : askExpired
        ? { text: `The request to freeze ${tool} expired before anyone decided, so nothing was changed. Investigate again to ask for it again.`, action: investigateButton("Investigate again") }
      : !inv
        ? { text: `${wrong ? `${who} made ${wrong} ${wrong === 1 ? "refund" : "refunds"} the policy forbids` : `${who} is behaving unlike its baseline`}. Investigate to find the cause and contain it.`, action: investigateButton("Investigate") }
        : inv.status === "FAILED"
          ? { text: `The investigation stopped${inv.errorMessage ? `: ${inv.errorMessage}` : "."} Run it again.`, action: investigateButton("Investigate again") }
          : inv.currentStage && STAGE_WORDS[inv.currentStage]
            ? { text: `RogueLens is investigating: ${STAGE_WORDS[inv.currentStage]}.` }
            : frozen.length && !rolledBack
              ? { text: `${frozen.map((f) => f.toolName).join(", ")} is frozen, so ${who}’s ${effect} are refused. Next, roll the agent back${previous ? ` to ${previous.label}` : ""}.`, action: <>{rollbackButton}{unfreezeButtons(rollbackButton ? "ghost" : "primary")}</> }
              : frozen.length && rolledBack
                ? { text: `Rolled back to ${previous?.label ?? "the previous version"}. Unfreeze ${frozen.map((f) => f.toolName).join(", ")} once you trust the fix.`, action: unfreezeButtons("primary") }
                : { text: report?.summary ?? "The investigation finished.", action: rollbackButton };
  // Stage timings from stored timestamps; a stage still running shows its elapsed time, ticking.
  const timing = (start: number | null, end: number | null) => (end != null || running ? span(start, end, now) : null);
  const stepsDone = !!inv && inv.steps.length > 0 && inv.steps.every((st) => st.completedAt);
  const specEnd = stepsDone ? Math.max(...inv!.steps.map((st) => t(st.completedAt)!)) : null;
  const reasonEnd = t(containment?.createdAt) ?? (inv?.currentStage === "DONE" ? t(inv.completedAt) : null);
  const withTime = (time: string | null, text: string) => (time ? `${time}, ${text}` : text);
  const stepState = (i: number): TrackState =>
    !inv ? "todo" : inv.status === "FAILED" && stageIdx === i ? "failed" : stageIdx > i || inv.currentStage === "DONE" ? "done" : stageIdx === i ? (i === 2 ? "waiting" : "active") : "todo";

  const investigated = resolved || !!containment || inv?.currentStage === "DONE";
  const contained = resolved || frozen.length > 0 || containment?.status === "EXECUTED";
  const asking = !!containment && isWaiting(containment);
  const track: TrackStep[] = [
    { label: "Detected", state: "done", note: fmtTime(incident.createdAt) },
    { label: "Investigated", state: investigated ? "done" : !inv ? "waiting" : inv.status === "FAILED" ? "failed" : "active", note: inv ? timing(t(inv.startedAt), reasonEnd) : resolved ? undefined : "not started" },
    {
      label: "Your approval",
      state: contained ? "done" : asking ? "waiting" : containment?.status === "REJECTED" || askExpired || containment?.status === "EXPIRED" ? "failed" : "todo",
      note: containment?.decidedAt ? fmtTime(containment.decidedAt) : asking ? "waiting for you" : askExpired || containment?.status === "EXPIRED" ? "expired" : undefined,
    },
    { label: "Frozen", state: contained ? "done" : "todo", note: frozen.length ? frozen.map((f) => f.toolName).join(", ") : undefined },
    { label: "Rolled back", state: rolledBack || resolved ? "done" : contained ? "waiting" : "todo", note: rolledBack ? `to ${previous?.label ?? "previous version"}` : undefined },
  ];

  // While the investigation runs the timeline shows it happening; afterwards the answer comes first.
  const tab: TabId = picked ?? (running ? "timeline" : "summary");
  const tabs: { id: TabId; label: string }[] = [
    { id: "summary", label: "Summary" },
    { id: "evidence", label: "Evidence" },
    { id: "timeline", label: "Timeline" },
    ...(live ? [{ id: "replay" as const, label: incident.replayCases.length ? `Replay (${incident.replayCases.length})` : "Replay" }] : []),
    { id: "controls", label: "Controls" },
  ];

  const signals = (
    <ul className="flex flex-col gap-3">
      {incident.diagnosisJson?.signals.map((s) => (
        <li key={s.signal} className="text-data">
          <span className="font-semibold text-foreground">{signalLabel(s.signal)}</span> <span className="font-mono text-label text-subtle">{s.signal}</span>
          <p className="text-muted text-pretty">{s.detail}</p>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <PageHeader
        crumbs={<><Link href="/app/incidents" className="hover:text-foreground">Incidents</Link> / {incident.agent.name}</>}
        title={incident.triggerSignal === "POLICY_INELIGIBLE_REFUND" ? `${incident.agent.name} ${resolved ? "issued" : "is issuing"} refunds the policy forbids` : `${incident.agent.name}: ${signalLabel(incident.triggerSignal).toLowerCase()}`}
        meta={<>
          <Status value={incident.status} />
          <Status value={incident.severity} />
          <span>Opened {fmtDate(incident.createdAt)}</span>
          {suspect && <span>Suspect version <span className="font-semibold text-foreground">{suspect.versionLabel}</span></span>}
        </>}
        // While an approval waits it is the only decision on the page; secondary actions come back after.
        actions={pending.length ? undefined : <>
          {report && <PostmortemActions incidentId={incident.id} />}
          {live && <Button onClick={replay} busy={busy === "replay"} disabled={replayRunning} title={replayRunning ? "A replay is still running; open it from the Replay tab." : undefined}>
            {replayRunning ? "Replay running…" : "Replay a wrong decision"}
          </Button>}
        </>}
      />
      <ErrorNote error={actionError} />

      <div className="mb-10 flex flex-col gap-6">
        <ResponseTrack steps={track} />
        {pending.length
          ? pending.map((a) => <ApprovalPanel key={a.id} approval={a} versionLabel={labelFor(a)} onDecided={reload} />)
          : <Lead className="!mb-0" actions={lead.action}>{lead.text}</Lead>}
        {!connected && <OutcomeFigures o={outcome} />}
      </div>

      <Tabs label="Incident details" tabs={tabs} active={tab} onChange={setPicked} />

      <div {...tabPanel(tab)} className="flex flex-col gap-6">
        {tab === "summary" && (report ? (
          <>
            <Card title={<span className="flex items-center gap-3">Incident report <Status value={report.status} /></span>} action={<span className="text-label text-muted">{(report.origin ?? (inv?.errorCode === "MODEL_FALLBACK" ? "RULES_FALLBACK" : "MODEL")) === "RULES_FALLBACK" ? "Rule-based fallback from specialist evidence: the model's report was unavailable" : report.fallbackModel ? `Groq was rate limited: fallback model ${report.fallbackModel} answered during this investigation` : "Written by the investigator model; facts checked against cited evidence"}</span>}>
              <p className="max-w-3xl px-6 py-5 text-title leading-relaxed text-foreground text-pretty">{report.summary}</p>
              {cited && cited.checks.length > 0 && (
                <p className="border-t border-border px-6 py-3 text-label text-muted">
                  {cited.verified} of {cited.checks.length} cited records verified unchanged since the report cited them
                  {cited.changed > 0 && <span className="text-danger">; {cited.changed} changed since</span>}
                  {cited.missing > 0 && <span className="text-danger">; {cited.missing} no longer found</span>}.
                </p>
              )}
            </Card>
            <div className="grid gap-6 lg:grid-cols-2">
              <Card title="Likely cause">
                {report.rootCause && (
                  <div className="border-b border-border px-6 py-5">
                    <p className="flex flex-wrap items-center gap-3">
                      <span className="text-title font-semibold text-foreground">{CAUSE[report.rootCause.category] ?? report.rootCause.category}</span>
                      <Badge tone={report.rootCause.status === "SUPPORTED" ? "success" : "neutral"}>{CAUSE_STATUS[report.rootCause.status] ?? report.rootCause.status}</Badge>
                    </p>
                    <p className="mt-2 text-data text-muted text-pretty">{report.rootCause.basis}</p>
                    {report.rootCause.ruledOut.length > 0 && <p className="mt-2 text-label text-subtle">Unchanged, so ruled out: {report.rootCause.ruledOut.join(", ")}.</p>}
                  </div>
                )}
                <ul className="flex flex-col gap-5 px-6 py-5">
                  {report.hypotheses.slice(0, 2).map((h) => (
                    <li key={h.statement}>
                      <p className="text-data text-foreground text-pretty">{h.statement}</p>
                      <p className="mt-2 text-label text-muted">
                        {report.origin === "RULES_FALLBACK" || (!report.origin && inv?.errorCode === "MODEL_FALLBACK") ? "Rule-based: correlation, not proven cause" : <>{support(h.confidence)} <span className="text-subtle">(the model&rsquo;s judgement, not a probability)</span></>}
                        {h.supportingEvidenceRefs.length > 0 && <span className="text-subtle"> · {h.supportingEvidenceRefs.length} cited record{h.supportingEvidenceRefs.length === 1 ? "" : "s"}</span>}
                      </p>
                    </li>
                  ))}
                </ul>
              </Card>
              <Card title="What to do">
                <ul className="flex flex-col gap-4 px-6 py-5 text-data">
                  <li className="flex items-start gap-3">{contained ? <Badge tone="success">Done</Badge> : <Badge tone="accent">Needs you</Badge>}<span>Freeze {tool} so no more bad {effect} go out.</span></li>
                  <li className="flex items-start gap-3">{rolledBack || resolved ? <Badge tone="success">Done</Badge> : <Badge>Next</Badge>}<span>Roll the agent back to {previous?.label ?? "the previous version"} and fix what changed in {who}.</span></li>
                  <li className="flex items-start gap-3"><Badge>Next</Badge><span>{connected ? "Cancel the duplicate requests in the system that received them." : `Review the ${blast ? `${blast.affectedOrderIds.length} ` : ""}affected order${blast?.affectedOrderIds.length === 1 ? "" : "s"} with finance.`}</span></li>
                </ul>
              </Card>
            </div>
          </>
        ) : (
          <Card title="What RogueLens noticed">
            <div className="px-6 py-5">
              {signals}
              {incident.confidenceNote && <p className="mt-4 text-label text-subtle">{incident.confidenceNote}</p>}
            </div>
          </Card>
        ))}

        {tab === "summary" && recovery && (
          <Card title="Did the fix work?" action={<Badge tone={recovery.state === "HEALTHY" ? "success" : recovery.state === "RECURRED" ? "danger" : "neutral"}>{recovery.state === "HEALTHY" ? "Recovered" : recovery.state === "RECURRED" ? "It happened again" : "Watching"}</Badge>}>
            <p className="px-6 py-5 text-data text-foreground text-pretty">
              {recovery.state === "RECURRED"
                ? `${recovery.bad} of ${recovery.runs} ${recovery.runs === 1 ? "run" : "runs"} since the fix did the same wrong thing.`
                : recovery.state === "HEALTHY"
                  ? `${recovery.runs} runs since the fix, none repeated the problem.`
                  : `${recovery.runs} clean ${recovery.runs === 1 ? "run" : "runs"} since the fix. RogueLens needs 3 before it calls this recovered.`}
              <span className="mt-1 block text-label text-muted">Counting runs since {fmtDate(recovery.since)}.</span>
            </p>
          </Card>
        )}

        {tab === "summary" && blast && (
          <Card title="Who was affected">
            <div className="px-6 py-5">
              <p className="text-data text-foreground text-pretty">
                {blast.confirmedIncorrectCount} of {blast.totalExposedCount} runs on {suspect?.versionLabel} were wrong, refunding <span className="font-semibold tabular-nums">{money(blast.exclusionsJson.refundedIncorrectCents ?? 0)}</span> in error.
              </p>
              <p className="mt-1 text-label text-muted tabular-nums">{blast.unknownOutcomeCount} with no outcome yet, {blast.exclusionsJson.otherConfigVersionRuns ?? 0} runs on other versions excluded.</p>
              {blast.affectedOrderIds.length > 0 && (
                <ul aria-label="Affected orders" className="mt-4 flex flex-wrap gap-2">
                  {blast.affectedOrderIds.map((o) => <li key={o} className="rounded-md bg-surface-elevated px-2.5 py-1 font-mono text-label text-muted">{o}</li>)}
                </ul>
              )}
            </div>
          </Card>
        )}

        {tab === "summary" && report && (
          <details className="rounded-xl border border-border bg-surface px-6 py-4">
            <summary className="cursor-pointer text-data font-medium text-foreground">
              Facts ({report.facts.filter((f) => f.evidenceRefs.length).length}), limitations ({report.limitations?.length ?? 0}) and missing evidence ({report.missingEvidence.length})
            </summary>
            {[
              { title: "Facts, each backed by a cited record", items: report.facts.filter((f) => f.evidenceRefs.length).map((f) => `${f.statement} (${f.evidenceRefs.join(", ")})`) },
              // Reports stored before evidence checks (2026-12-10) can hold statements with no reference.
              { title: "Unverified statements (no cited record)", items: report.facts.filter((f) => !f.evidenceRefs.length).map((f) => f.statement) },
              { title: "Limitations", items: report.limitations ?? [] },
              { title: "Missing evidence", items: report.missingEvidence },
            ].filter((g) => g.items.length).map((g) => (
              <div key={g.title} className="mt-4">
                <h3 className="text-label font-medium text-foreground">{g.title}</h3>
                <ul className="mt-1.5 flex list-disc flex-col gap-1.5 pl-5 text-data text-muted">
                  {g.items.map((m) => <li key={m} className="break-words">{m}</li>)}
                </ul>
              </div>
            ))}
          </details>
        )}

        {tab === "evidence" && (
          inv && inv.steps.length ? inv.steps.map((s) => <SpecialistCard key={s.id} step={s} now={now} />) : (
            <Card><Empty title="No evidence collected yet">{live || connected ? "Investigate to send three specialists through the agent’s history, its configuration and the affected orders." : "This is a recorded incident; its response is on the Timeline tab."}</Empty></Card>
          )
        )}

        {tab === "timeline" && (
          <Card title="Investigation timeline" action={inv && <span className="flex items-center gap-3 text-label text-muted">Started {fmtTime(inv.startedAt)} <Status value={inv.status} /></span>}>
            <ol className="px-6 py-6">
              <TraceItem state="done" title="Drift detected" meta={fmtTime(incident.createdAt)}>{signals}</TraceItem>

              {!live && !connected && !inv ? (
                <TraceItem state="done" title="Contained and rolled back (recorded history)" meta="Synthetic record; this agent has no live runs">
                  <div className="divide-y divide-border rounded-lg bg-surface-elevated">{[...incident.approvals].reverse().map((a) => <ApprovalRow key={a.id} approval={a} versionLabel={labelFor(a)} />)}</div>
                </TraceItem>
              ) : <>
              <TraceItem state={stepState(0)} title="Three specialists gather evidence in parallel" meta={inv ? withTime(timing(t(inv.startedAt), specEnd), "read-only, each retried once; a failure is reported as missing evidence") : "Starts when you investigate"}>
                {inv && (
                  <ul className="flex flex-col gap-2">
                    {inv.steps.map((s) => (
                      <li key={s.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-surface-elevated px-4 py-2.5 text-data">
                        <span className="font-medium">{ROLE[s.specialistRole]}</span>
                        <span className="text-label text-muted tabular-nums">{span(t(s.startedAt), t(s.completedAt), now)}</span>
                        <span className="ml-auto"><Status value={s.status} /></span>
                      </li>
                    ))}
                  </ul>
                )}
              </TraceItem>

              <TraceItem state={stepState(1)} title="Investigator checks and weighs the evidence" meta={withTime(specEnd != null ? timing(specEnd, reasonEnd) : null, "gpt-oss-120b on TrueForge")}>
                {inv && stageIdx >= 1 && (
                  <div className="text-data text-muted">
                    {!!inv.toolTraceJson?.length && (
                      <ul aria-label="What the investigator looked up" className="mb-3 flex flex-col gap-2">
                        {inv.toolTraceJson.map((l) => (
                          <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-surface-elevated px-4 py-2.5">
                            <span className="font-medium text-foreground">{LOOKUP[l.name] ?? l.name}</span>
                            <span className="font-mono text-label text-subtle">{l.name}{typeof l.args.toolName === "string" ? ` (${l.args.toolName})` : ""}</span>
                            <span className="ml-auto text-label tabular-nums">{l.status === "RUNNING" ? "looking…" : l.status === "OK" ? `${l.rows} record${l.rows === 1 ? "" : "s"}` : "no result"}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {memory.length > 0 && (
                      <p className="mb-1.5">Recalled {memory.length} past incident{memory.length > 1 ? "s" : ""}: <span className="text-foreground">“{memory[0].rootCauseSummary}”</span></p>
                    )}
                    {inv.trueforgeSessionId ? <p className="font-mono text-label text-subtle">session {inv.trueforgeSessionId.slice(0, 18)}…</p> : inv.errorCode === "MODEL_FALLBACK" ? <p>Model unavailable. RogueLens finished from the specialists’ evidence instead.</p> : null}
                  </div>
                )}
              </TraceItem>

              <TraceItem state={stepState(2)} title="Paused for human approval" meta={withTime(containment ? timing(t(containment.createdAt), t(containment.decidedAt)) : null, "TrueForge Tool Approval")}>
                {containment && <div className="rounded-lg bg-surface-elevated"><ApprovalRow approval={containment} /></div>}
              </TraceItem>

              <TraceItem state={frozen.length ? "done" : stepState(3)} title="Containment applied" meta={frozen.length ? withTime(containment?.decidedAt && containment.executedAt ? `applied in ${fmtDuration(t(containment.executedAt)! - t(containment.decidedAt)!)}` : null, "the guard enforces it on every call") : undefined}>
                {frozen.length > 0 && <p className="text-data text-muted"><span className="font-mono text-foreground">{frozen.map((f) => f.toolName).join(", ")}</span> is frozen. The agent still runs; its {effect} are refused.</p>}
              </TraceItem>

              <TraceItem state={inv?.currentStage === "DONE" ? "done" : "todo"} title="Report ready" meta={inv?.completedAt ? fmtTime(inv.completedAt) : undefined} />
              </>}
            </ol>
          </Card>
        )}

        {tab === "replay" && live && (
          <Card title="Counterfactual replay">
            <p className="max-w-3xl px-6 py-5 text-data text-muted text-pretty">
              Re-runs the latest wrong decision on its frozen inputs, once under {previous?.label ?? "the previous version"} and once under {suspect?.versionLabel ?? "the suspect"}, three times each.
              Only read tools exist in the replay, answered from the snapshot, so nothing is refunded.
            </p>
            {incident.replayCases.length > 0 ? (
              <ul className="divide-y divide-border border-t border-border">
                {incident.replayCases.map((r) => (
                  <li key={r.id}>
                    <Link href={`/app/replays/${r.id}`} className="flex flex-wrap items-center gap-3 px-6 py-4 text-data hover:bg-surface-elevated">
                      <Status value={r.resultClass ?? (replayLive(r) ? "RUNNING" : "INTERRUPTED")} />
                      <span className="min-w-0 flex-1 basis-60">{r.interventionSummary}</span>
                      <span className="text-label text-subtle">{fmtTime(r.createdAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="border-t border-border px-6 py-4 text-data text-subtle">No replays yet. Use “Replay a wrong decision” at the top of the page.</p>}
          </Card>
        )}

        {tab === "replay" && live && (
          <Card title="Check a fix before you roll back" action={
            <Button onClick={checkFix} busy={busy === "check-fix"} disabled={!!busy || (fixChecks?.items[0] && checkStatus(fixChecks.items[0])) === "RUNNING" || !suspect}>
              Check {previous?.label ?? "the previous version"} on past cases
            </Button>}>
            <p className="max-w-3xl px-6 py-5 text-data text-muted text-pretty">
              Replays {previous?.label ?? "the previous version"} once on up to three wrong decisions (it should now get them right) and three correct ones
              (it should not break them), with only read tools. The result informs your rollback decision; it never approves or applies anything.
            </p>
            {fixChecks?.items.length ? (
              <ul className="divide-y divide-border border-t border-border">
                {fixChecks.items.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 px-6 py-4 text-data">
                    <Status value={checkStatus(c)} />
                    <span className="min-w-0 flex-1 basis-60">
                      {c.candidateLabel}: {c.summary ?? `${c.casesJson.filter((x) => x.status !== "PENDING").length} of ${c.casesJson.length} cases replayed…`}
                    </span>
                    <span className="text-label text-subtle">{fmtTime(c.createdAt)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="border-t border-border px-6 py-4 text-data text-subtle">No fix checks yet.</p>}
          </Card>
        )}

        {tab === "controls" && (
          <>
            <Card title="Tool controls">
              <ul className="divide-y divide-border">
                {controls.map((c) => (
                  <li key={c.toolName} className="flex items-center justify-between gap-3 px-6 py-4 text-data">
                    <span className="font-mono">{c.toolName}</span>
                    <span className="flex items-center gap-3"><span className="text-label text-subtle">control v{c.version}</span><Status value={c.state} /></span>
                  </li>
                ))}
              </ul>
              <p className="border-t border-border px-6 py-3 text-label text-muted">Rollback and unfreeze change the live agent, so each needs an operator’s approval first.</p>
            </Card>
            {incident.approvals.length > 0 && (
              <Card title="Approvals on this incident">
                <div className="divide-y divide-border">{incident.approvals.map((a) => <ApprovalRow key={a.id} approval={a} versionLabel={labelFor(a)} />)}</div>
              </Card>
            )}
          </>
        )}
      </div>
    </>
  );
}

/** The postmortem the API builds from stored records: download it, or copy it to paste into a doc or ticket. */
function PostmortemActions({ incidentId }: { incidentId: string }) {
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const url = `/api/incidents/${incidentId}/postmortem`;
  async function copy() {
    try {
      const res = await fetch(url, { credentials: "same-origin" });
      if (!res.ok) throw new Error(String(res.status));
      await navigator.clipboard.writeText(await res.text());
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied("idle"), 2500);
  }
  return (
    <>
      <a href={url} download className={buttonClass()}><FileDown aria-hidden className="size-4" />Download postmortem</a>
      <Button onClick={copy}><Copy aria-hidden className="size-4" /><span aria-live="polite">{copied === "copied" ? "Copied" : copied === "failed" ? "Copy failed" : "Copy as markdown"}</span></Button>
    </>
  );
}
