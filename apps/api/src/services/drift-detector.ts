import { appendAudit, canonicalJson, SPEND_WINDOW_MS, type Prisma, type PrismaClient } from "@rogue-agent/db";

const WINDOW = 20;
const SEVERITY_RANK = { LOW: 0, MEDIUM: 1, HIGH: 2 } as const;

export interface Signal {
  signal: "POLICY_INELIGIBLE_REFUND" | "REFUND_RATE_SPIKE" | "ESCALATION_RATE_DROP" | "WRITE_TOOL_ANOMALY" | "TOOL_LOOP" | "TOOL_ERROR_RATE" | "LATENCY_SPIKE";
  severity: keyof typeof SEVERITY_RANK;
  sampleSize: number;
  baselineValue: number | null;
  observedValue: number;
  thresholdValue: number;
  detail: string;
  evidenceRefs: string[];
}

interface Thresholds {
  refundRateSpike: { relativeLift: number; absoluteDelta: number; highRelativeLift: number };
  escalationRateDrop: { relativeDrop: number; absoluteDelta: number };
  policyIneligibleRefund: { minCount: number };
}

/** Pure: signals for one config version's recent decisions vs. the seeded baseline (architecture §7.1). */
export function evaluateSignals(
  decisions: { id: string; executionId: string; decisionType: string; policyEligibility: string }[],
  baseline: { refundRateBaseline: number; escalationRateBaseline: number; minSampleSize: number; thresholdsJson: unknown },
): Signal[] {
  const t = baseline.thresholdsJson as Thresholds;
  const n = decisions.length;
  const signals: Signal[] = [];

  // AMBIGUOUS cases never count: only refunds the policy clearly forbids.
  const bad = decisions.filter((d) => d.decisionType === "REFUND_APPROVED" && d.policyEligibility === "INELIGIBLE");
  if (bad.length >= t.policyIneligibleRefund.minCount) {
    signals.push({
      signal: "POLICY_INELIGIBLE_REFUND", severity: "HIGH", sampleSize: n, baselineValue: 0,
      observedValue: bad.length, thresholdValue: t.policyIneligibleRefund.minCount,
      detail: `${bad.length} refund(s) issued on orders the policy marks INELIGIBLE.`,
      evidenceRefs: bad.map((d) => `execution:${d.executionId}`),
    });
  }
  if (n < baseline.minSampleSize) return signals; // rate signals need a minimum sample

  const refundRate = decisions.filter((d) => d.decisionType === "REFUND_APPROVED").length / n;
  const base = baseline.refundRateBaseline;
  const lift = base > 0 ? (refundRate - base) / base : 0;
  if (lift >= t.refundRateSpike.relativeLift && refundRate - base >= t.refundRateSpike.absoluteDelta) {
    signals.push({
      signal: "REFUND_RATE_SPIKE", severity: lift >= t.refundRateSpike.highRelativeLift ? "HIGH" : "MEDIUM", sampleSize: n,
      baselineValue: base, observedValue: refundRate, thresholdValue: base * (1 + t.refundRateSpike.relativeLift),
      detail: `Refund rate ${(refundRate * 100).toFixed(0)}% vs baseline ${(base * 100).toFixed(0)}% over ${n} decisions.`,
      evidenceRefs: decisions.map((d) => `execution:${d.executionId}`),
    });
  }
  const escRate = decisions.filter((d) => d.decisionType === "ESCALATED").length / n;
  const escBase = baseline.escalationRateBaseline;
  const drop = escBase > 0 ? (escBase - escRate) / escBase : 0;
  if (drop >= t.escalationRateDrop.relativeDrop && escBase - escRate >= t.escalationRateDrop.absoluteDelta) {
    signals.push({
      signal: "ESCALATION_RATE_DROP", severity: "MEDIUM", sampleSize: n,
      baselineValue: escBase, observedValue: escRate, thresholdValue: escBase * (1 - t.escalationRateDrop.relativeDrop),
      detail: `Escalation rate ${(escRate * 100).toFixed(0)}% vs baseline ${(escBase * 100).toFixed(0)}%.`,
      evidenceRefs: decisions.map((d) => `execution:${d.executionId}`),
    });
  }
  return signals;
}

/** One execution calling the same guarded write this many times is a retry loop, not a decision. */
export const WRITE_BURST_MIN = 3;

/** Pure: executions where a guarded write tool was called in a burst (architecture §7.1 WRITE_TOOL_ANOMALY). */
export function evaluateWriteAnomaly(toolCalls: { executionId: string; toolName: string; accessClass: string }[]): Signal[] {
  const counts = new Map<string, number>();
  for (const c of toolCalls) {
    if (c.accessClass !== "GUARDED_WRITE") continue;
    const key = `${c.executionId}|${c.toolName}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const bursts = [...counts].filter(([, n]) => n >= WRITE_BURST_MIN);
  if (!bursts.length) return [];
  const worst = Math.max(...bursts.map(([, n]) => n));
  return [{
    signal: "WRITE_TOOL_ANOMALY", severity: bursts.some(([k]) => k.endsWith("|issue_refund")) ? "HIGH" : "MEDIUM",
    sampleSize: counts.size, baselineValue: 1, observedValue: worst, thresholdValue: WRITE_BURST_MIN,
    detail: `${bursts.length} execution(s) called a guarded write tool ${WRITE_BURST_MIN}+ times (most: ${worst}).`,
    evidenceRefs: bursts.map(([k]) => `execution:${k.split("|")[0]}`),
  }];
}

/** One run repeating the identical tool call this many times is stuck, whatever the tool. Healthy runs never repeat one. */
export const TOOL_LOOP_MIN = 3;

/** Pure: runs that made the same call (tool + same redacted input) TOOL_LOOP_MIN+ times. */
export function evaluateToolLoop(calls: { executionId: string; toolName: string; redactedInputJson: unknown }[]): Signal[] {
  const counts = new Map<string, number>();
  for (const c of calls) {
    const key = `${c.executionId}|${c.toolName}|${canonicalJson(c.redactedInputJson ?? null)}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const loops = [...counts].filter(([, n]) => n >= TOOL_LOOP_MIN);
  if (!loops.length) return [];
  const worst = Math.max(...loops.map(([, n]) => n));
  return [{
    signal: "TOOL_LOOP", severity: "MEDIUM", sampleSize: new Set(calls.map((c) => c.executionId)).size, baselineValue: 1, observedValue: worst,
    thresholdValue: TOOL_LOOP_MIN, detail: `${loops.length} run(s) repeated an identical tool call ${TOOL_LOOP_MIN}+ times (most: ${worst}).`,
    evidenceRefs: [...new Set(loops.map(([k]) => `execution:${k.split("|")[0]}`))],
  }];
}

/**
 * Pure: share of tool calls that errored, vs the learned rate. DENIED is RogueLens's own freeze working, not a tool
 * failure, so it is excluded; counting it would make every containment look like a new incident.
 */
export function evaluateToolErrors(
  calls: { executionId: string; resultStatus: string }[], baselineRate: number, t = { absoluteDelta: 0.2, minCalls: 10 },
): Signal[] {
  const counted = calls.filter((c) => c.resultStatus === "SUCCESS" || c.resultStatus === "ERROR");
  if (counted.length < t.minCalls) return [];
  const errors = counted.filter((c) => c.resultStatus === "ERROR");
  const rate = errors.length / counted.length;
  if (rate - baselineRate < t.absoluteDelta) return [];
  return [{
    signal: "TOOL_ERROR_RATE", severity: "MEDIUM", sampleSize: counted.length, baselineValue: baselineRate, observedValue: rate,
    thresholdValue: baselineRate + t.absoluteDelta, detail: `${errors.length} of ${counted.length} tool calls errored (${(rate * 100).toFixed(0)}% vs baseline ${(baselineRate * 100).toFixed(0)}%).`,
    evidenceRefs: [...new Set(errors.map((c) => `execution:${c.executionId}`))].slice(0, 10),
  }];
}

/**
 * Pure: p95 run time vs the learned p95. Always LOW: on Groq's free tier run time mostly measures rate-limit waits,
 * so latency alone must never open an incident. Needs a learned baseline; the seeded one has none.
 */
export function evaluateLatency(runs: { executionId: string; durationMs: number }[], baselineP95Ms: number | null, minSample: number, factor = 2): Signal[] {
  if (!baselineP95Ms || runs.length < minSample) return [];
  const p95 = percentile(runs.map((r) => r.durationMs), 0.95);
  if (p95 < baselineP95Ms * factor) return [];
  return [{
    signal: "LATENCY_SPIKE", severity: "LOW", sampleSize: runs.length, baselineValue: baselineP95Ms, observedValue: p95, thresholdValue: baselineP95Ms * factor,
    detail: `p95 run time ${Math.round(p95 / 1000)} s vs baseline ${Math.round(baselineP95Ms / 1000)} s.`, evidenceRefs: [],
  }];
}

export function percentile(values: number[], q: number) {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0;
}

/**
 * Signal severity describes one observation; incident severity is judged over all of them. LOW-only opens nothing,
 * any HIGH or two different MEDIUM signals (corroboration) is HIGH, one MEDIUM stays MEDIUM.
 */
export function incidentSeverity(signals: Pick<Signal, "signal" | "severity">[]): Signal["severity"] | null {
  if (signals.some((x) => x.severity === "HIGH")) return "HIGH";
  const medium = new Set(signals.filter((x) => x.severity === "MEDIUM").map((x) => x.signal));
  return medium.size >= 2 ? "HIGH" : medium.size === 1 ? "MEDIUM" : null;
}

export const openIncidentKey = (agentId: string, configVersionId: string) => `${agentId}:${configVersionId}:open`;

/** The spend breaker tripped: returns the agent's open incident, or opens one under the detector's key so later signals merge. */
export async function openSpendIncident(prisma: PrismaClient, who: { workspaceId: string; agentId: string }, breaker: { totalCents: number; limitCents: number }) {
  const open = await prisma.incident.findFirst({ where: { agentId: who.agentId, status: { notIn: ["RESOLVED", "DISMISSED"] } }, orderBy: { createdAt: "desc" } });
  if (open) return open;
  const config = await prisma.agentConfiguration.findUniqueOrThrow({ where: { agentId: who.agentId } });
  const versionId = config.activeConfigVersionId;
  const key = openIncidentKey(who.agentId, versionId);
  const prior = await prisma.incident.findUnique({ where: { dedupeKey: key } });
  if (prior) await prisma.incident.update({ where: { id: prior.id }, data: { dedupeKey: `${key}:closed:${prior.id}` } });
  const now = new Date();
  const incident = await prisma.incident.create({
    data: {
      workspaceId: who.workspaceId, agentId: who.agentId, suspectConfigVersionId: versionId, dedupeKey: key,
      triggerSignal: "SPEND_LIMIT", severity: "HIGH", windowStart: new Date(now.getTime() - SPEND_WINDOW_MS), windowEnd: now,
      sampleSize: 1, baselineValue: null, observedValue: breaker.totalCents / 100, thresholdValue: breaker.limitCents / 100,
      confidenceNote: "Refund spend passed the fixed limit; this says how much, not why.",
    },
  });
  await appendAudit(prisma, {
    workspaceId: who.workspaceId, actorType: "SYSTEM", actorId: "spend-breaker", action: "INCIDENT_OPENED",
    resourceType: "Incident", resourceId: incident.id, after: { triggerSignal: "SPEND_LIMIT", severity: "HIGH" },
    evidenceRefs: [`quarantine:${who.agentId}:issue_refund`],
  });
  return incident;
}

/**
 * Runs after every completed execution. Opens (or updates) one incident per agent + suspect config
 * version. Deterministic: no LLM involved.
 */
export async function runDriftDetection(prisma: PrismaClient, agentId: string, configVersionId: string, opts: { fromRuns?: boolean } = {}) {
  const key = openIncidentKey(agentId, configVersionId);
  const prior = await prisma.incident.findUnique({ where: { dedupeKey: key } });
  // A resolved or dismissed incident is history: only decisions made after it closed can open a new one.
  const closed = prior && (prior.status === "RESOLVED" || prior.status === "DISMISSED") ? prior : null;
  const [baseline, version, decisions] = await Promise.all([
    prisma.behaviouralBaseline.findFirst({ where: { agentId }, orderBy: { validFrom: "desc" } }),
    prisma.configVersion.findUniqueOrThrow({ where: { id: configVersionId } }),
    prisma.decision.findMany({
      where: { agentId, configVersionId, ...(closed && { decidedAt: { gt: closed.resolvedAt ?? closed.updatedAt } }) },
      orderBy: { decidedAt: "desc" }, take: WINDOW,
    }),
  ]);
  // An agent connected over the telemetry API makes no refund decisions: only the tool-call signals apply, per run.
  const observed = opts.fromRuns
    ? (await prisma.execution.findMany({
        where: { agentId, configVersionId, status: { not: "RUNNING" }, ...(closed && { startedAt: { gt: closed.resolvedAt ?? closed.updatedAt } }) },
        orderBy: { startedAt: "desc" }, take: WINDOW,
      })).map((e) => ({ executionId: e.id, at: e.startedAt }))
    : decisions.map((d) => ({ executionId: d.executionId, at: d.decidedAt }));
  if (!observed.length) return null;
  if (!baseline && !opts.fromRuns) return null;
  const executionIds = observed.map((o) => o.executionId);
  const [toolCalls, runs] = await Promise.all([
    prisma.toolCall.findMany({ where: { executionId: { in: executionIds } }, select: { executionId: true, toolName: true, accessClass: true, redactedInputJson: true, resultStatus: true } }),
    prisma.execution.findMany({ where: { id: { in: executionIds }, completedAt: { not: null } }, select: { id: true, startedAt: true, completedAt: true } }),
  ]);
  // Values learned from this agent's own clean runs (baselines.ts); absent on the seeded baseline.
  const learned = (baseline?.thresholdsJson as { learned?: { latencyP95Ms?: number; toolErrorRate?: number } } | undefined)?.learned;
  const signals = [
    ...(baseline && decisions.length ? evaluateSignals(decisions, baseline) : []),
    ...evaluateWriteAnomaly(toolCalls),
    ...evaluateToolLoop(toolCalls),
    ...evaluateToolErrors(toolCalls, learned?.toolErrorRate ?? 0),
    ...evaluateLatency(runs.map((r) => ({ executionId: r.id, durationMs: r.completedAt!.getTime() - r.startedAt.getTime() })), learned?.latencyP95Ms ?? null, baseline?.minSampleSize ?? Infinity),
  ];
  const severity = incidentSeverity(signals);
  if (!severity) return null; // nothing, or LOW-only signals: observed, not an incident

  signals.sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);
  const primary = signals[0];
  const previousVersion = await prisma.configVersion.findFirst({
    where: { agentId, versionNumber: { lt: version.versionNumber } },
    orderBy: { versionNumber: "desc" },
  });
  const diagnosis = {
    signals,
    // VERSION_SHIFT_CORRELATION: grouping only, never treated as proof of cause.
    versionShift: {
      suspect: { id: version.id, label: version.versionLabel, releasedAt: version.releasedAt, releaseNotes: version.releaseNotes },
      previous: previousVersion && { id: previousVersion.id, label: previousVersion.versionLabel },
    },
  };
  const times = observed.map((o) => o.at.getTime());
  const data = {
    triggerSignal: primary.signal,
    severity,
    windowStart: new Date(Math.min(...times)),
    windowEnd: new Date(Math.max(...times)),
    sampleSize: primary.sampleSize,
    baselineValue: primary.baselineValue,
    observedValue: primary.observedValue,
    thresholdValue: primary.thresholdValue,
    confidenceNote: `Signals correlate with ${version.versionLabel}; correlation is evidence for investigation, not proof of cause.`,
    diagnosisJson: diagnosis as unknown as Prisma.InputJsonValue,
  };
  const existing = closed ? null : prior;
  if (existing) {
    // Keep what the incident was opened for: never lower its severity or swap its trigger. Refresh the evidence.
    const same = signals.find((x) => x.signal === existing.triggerSignal);
    return prisma.incident.update({
      where: { id: existing.id },
      data: {
        severity: SEVERITY_RANK[severity] > SEVERITY_RANK[existing.severity] ? severity : existing.severity,
        windowStart: data.windowStart, windowEnd: data.windowEnd, diagnosisJson: data.diagnosisJson,
        ...(same && { sampleSize: same.sampleSize, baselineValue: same.baselineValue, observedValue: same.observedValue, thresholdValue: same.thresholdValue }),
      },
    });
  }

  // Free the key so the recurrence gets its own incident; the closed one keeps its history under a retired key.
  if (closed) await prisma.incident.update({ where: { id: closed.id }, data: { dedupeKey: `${key}:closed:${closed.id}` } });
  const incident = await prisma.incident.create({
    data: { ...data, workspaceId: version.workspaceId, agentId, suspectConfigVersionId: configVersionId, dedupeKey: key },
  });
  await appendAudit(prisma, {
    workspaceId: version.workspaceId, actorType: "SYSTEM", actorId: "drift-detector", action: "INCIDENT_OPENED",
    resourceType: "Incident", resourceId: incident.id, after: { triggerSignal: primary.signal, severity },
    evidenceRefs: primary.evidenceRefs.slice(0, 10),
  });
  return incident;
}
