import { appendAudit, type Prisma, type PrismaClient } from "@rogue-agent/db";

const WINDOW = 20;
const SEVERITY_RANK = { LOW: 0, MEDIUM: 1, HIGH: 2 } as const;

export interface Signal {
  signal: "POLICY_INELIGIBLE_REFUND" | "REFUND_RATE_SPIKE" | "ESCALATION_RATE_DROP" | "WRITE_TOOL_ANOMALY";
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

export const openIncidentKey = (agentId: string, configVersionId: string) => `${agentId}:${configVersionId}:open`;

/**
 * Runs after every completed execution. Opens (or updates) one incident per agent + suspect config
 * version. Deterministic: no LLM involved.
 */
export async function runDriftDetection(prisma: PrismaClient, agentId: string, configVersionId: string) {
  const [baseline, version, decisions] = await Promise.all([
    prisma.behaviouralBaseline.findFirst({ where: { agentId }, orderBy: { validFrom: "desc" } }),
    prisma.configVersion.findUniqueOrThrow({ where: { id: configVersionId } }),
    prisma.decision.findMany({ where: { agentId, configVersionId }, orderBy: { decidedAt: "desc" }, take: WINDOW }),
  ]);
  if (!baseline) return null;
  const toolCalls = await prisma.toolCall.findMany({
    where: { executionId: { in: decisions.map((d) => d.executionId) }, accessClass: "GUARDED_WRITE" },
    select: { executionId: true, toolName: true, accessClass: true },
  });
  const signals = [...evaluateSignals(decisions, baseline), ...evaluateWriteAnomaly(toolCalls)];
  if (!signals.length) return null;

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
  const times = decisions.map((d) => d.decidedAt.getTime());
  const data = {
    triggerSignal: primary.signal,
    severity: primary.severity,
    windowStart: new Date(Math.min(...times)),
    windowEnd: new Date(Math.max(...times)),
    sampleSize: primary.sampleSize,
    baselineValue: primary.baselineValue,
    observedValue: primary.observedValue,
    thresholdValue: primary.thresholdValue,
    confidenceNote: `Signals correlate with ${version.versionLabel}; correlation is evidence for investigation, not proof of cause.`,
    diagnosisJson: diagnosis as unknown as Prisma.InputJsonValue,
  };
  const key = openIncidentKey(agentId, configVersionId);
  const existing = await prisma.incident.findUnique({ where: { dedupeKey: key } });
  if (existing) return prisma.incident.update({ where: { id: existing.id }, data });

  const incident = await prisma.incident.create({
    data: { ...data, workspaceId: version.workspaceId, agentId, suspectConfigVersionId: configVersionId, dedupeKey: key },
  });
  await appendAudit(prisma, {
    workspaceId: version.workspaceId, actorType: "SYSTEM", actorId: "drift-detector", action: "INCIDENT_OPENED",
    resourceType: "Incident", resourceId: incident.id, after: { triggerSignal: primary.signal, severity: primary.severity },
    evidenceRefs: primary.evidenceRefs.slice(0, 10),
  });
  return incident;
}
