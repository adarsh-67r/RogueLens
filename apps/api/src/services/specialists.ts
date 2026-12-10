import { computeBlastRadius, type PrismaClient } from "@rogue-agent/db";
import type { SpecialistFinding } from "@rogue-agent/shared";

type Incident = { id: string; agentId: string; suspectConfigVersionId: string | null };
export type SpecialistResult = SpecialistFinding & { data: Record<string, unknown> };

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

async function versions(prisma: PrismaClient, incident: Incident) {
  if (!incident.suspectConfigVersionId) throw new Error("Incident names no suspect config version.");
  const suspect = await prisma.configVersion.findUniqueOrThrow({ where: { id: incident.suspectConfigVersionId } });
  const previous = await prisma.configVersion.findFirst({
    where: { agentId: incident.agentId, versionNumber: { lt: suspect.versionNumber } },
    orderBy: { versionNumber: "desc" },
  });
  return { suspect, previous };
}

/** Behaviour analyst: how decisions under the suspect version differ from the previous one. */
export async function behaviourSpecialist(prisma: PrismaClient, incident: Incident): Promise<SpecialistResult> {
  const { suspect, previous } = await versions(prisma, incident);
  const stats = async (configVersionId: string) => {
    const decisions = await prisma.decision.findMany({ where: { agentId: incident.agentId, configVersionId } });
    const orders = await prisma.syntheticOrder.findMany({
      where: { id: { in: decisions.map((d) => d.orderId).filter((x): x is string => !!x) } },
      include: { customer: true },
    });
    const tier = new Map(orders.map((o) => [o.id, o.customer.tier]));
    const bad = decisions.filter((d) => d.decisionType === "REFUND_APPROVED" && d.policyEligibility === "INELIGIBLE");
    const skipped = decisions.filter((d) => (d.structuredOutputJson as { calledPolicyCheck?: boolean } | null)?.calledPolicyCheck === false);
    const badByTier: Record<string, number> = {};
    for (const d of bad) badByTier[tier.get(d.orderId ?? "") ?? "UNKNOWN"] = (badByTier[tier.get(d.orderId ?? "") ?? "UNKNOWN"] ?? 0) + 1;
    return {
      decisions: decisions.length,
      refundRatePct: pct(decisions.filter((d) => d.decisionType === "REFUND_APPROVED").length, decisions.length),
      escalationRatePct: pct(decisions.filter((d) => d.decisionType === "ESCALATED").length, decisions.length),
      ineligibleRefunds: bad.length,
      ineligibleRefundsByTier: badByTier,
      skippedPolicyCheckPct: pct(skipped.length, decisions.length),
      badExecutionRefs: bad.slice(0, 8).map((d) => `execution:${d.executionId}`),
    };
  };
  const s = await stats(suspect.id);
  const p = previous ? await stats(previous.id) : null;
  const findings = [
    `${suspect.versionLabel}: ${s.decisions} decisions, refund rate ${s.refundRatePct}%, escalation rate ${s.escalationRatePct}%, ${s.ineligibleRefunds} refund(s) on INELIGIBLE orders.`,
    `${suspect.versionLabel} skipped check_refund_policy in ${s.skippedPolicyCheckPct}% of decisions.`,
  ];
  if (Object.keys(s.ineligibleRefundsByTier).length) findings.push(`Ineligible refunds by customer tier: ${JSON.stringify(s.ineligibleRefundsByTier)}.`);
  if (p && previous) findings.push(`${previous.versionLabel}: ${p.decisions} decisions, refund rate ${p.refundRatePct}%, ${p.ineligibleRefunds} ineligible refund(s), skipped policy check in ${p.skippedPolicyCheckPct}%.`);
  const missing = [];
  if (!p || p.decisions === 0) missing.push("No decisions recorded under the previous config version to compare against.");
  return {
    status: missing.length ? "PARTIAL" : "SUCCEEDED",
    findings, evidenceRefs: s.badExecutionRefs, missingEvidence: missing,
    limitations: ["Rates come from a small synthetic sample; differences are evidence, not proof."],
    data: { suspect: s, previous: p },
  };
}

/** Configuration investigator: exact prompt / model / tool / policy differences between versions. */
export async function configurationSpecialist(prisma: PrismaClient, incident: Incident): Promise<SpecialistResult> {
  const { suspect, previous } = await versions(prisma, incident);
  if (!previous) {
    return { status: "PARTIAL", findings: [`${suspect.versionLabel} has no earlier version to compare.`], evidenceRefs: [`config:${suspect.id}`], missingEvidence: ["previous config version"], limitations: [], data: {} };
  }
  const before = new Set(previous.promptText.split("\n").map((l) => l.trim()).filter(Boolean));
  const after = new Set(suspect.promptText.split("\n").map((l) => l.trim()).filter(Boolean));
  const added = [...after].filter((l) => !before.has(l));
  const removed = [...before].filter((l) => !after.has(l));
  const findings = [
    `${suspect.versionLabel} released ${suspect.releasedAt.toISOString().slice(0, 10)}: "${suspect.releaseNotes}".`,
    `Prompt hash changed: ${previous.promptHash.slice(0, 12)} → ${suspect.promptHash.slice(0, 12)}. ${added.length} line(s) added, ${removed.length} removed.`,
    ...added.map((l) => `Added prompt line: "${l}"`),
    ...removed.map((l) => `Removed prompt line: "${l}"`),
  ];
  if (previous.modelId !== suspect.modelId) findings.push(`Model changed: ${previous.modelId} → ${suspect.modelId}.`);
  if (previous.toolSchemaHash !== suspect.toolSchemaHash) findings.push("Tool schema changed between versions.");
  else findings.push("Tool schemas and allowlist are identical between versions.");
  if (previous.businessPolicyId !== suspect.businessPolicyId) findings.push("Business policy changed between versions.");
  else findings.push("Both versions run under the same business policy.");
  return {
    status: "SUCCEEDED", findings, evidenceRefs: [`config:${previous.id}`, `config:${suspect.id}`], missingEvidence: [], limitations: [],
    data: { previous: previous.versionLabel, suspect: suspect.versionLabel, previousId: previous.id, suspectId: suspect.id, added, removed },
  };
}

/** Impact analyst: deterministic blast radius (§7.3). */
export async function impactSpecialist(prisma: PrismaClient, incident: Incident): Promise<SpecialistResult> {
  const b = await computeBlastRadius(prisma, incident.id);
  const ex = b.exclusionsJson as { refundedIncorrectCents?: number; refundedIncorrectCount?: number; otherConfigVersionRuns?: number };
  return {
    status: b.unknownOutcomeCount ? "PARTIAL" : "SUCCEEDED",
    findings: [
      `${b.totalExposedCount} execution(s) ran under the suspect version; ${b.confirmedIncorrectCount} confirmed incorrect, ${b.unknownOutcomeCount} without an outcome.`,
      `Money refunded incorrectly: INR ${((ex.refundedIncorrectCents ?? 0) / 100).toFixed(2)} (Indian rupees) in ${ex.refundedIncorrectCount ?? 0} refund(s). Any other incorrect decision moved no money.`,
      `${ex.otherConfigVersionRuns ?? 0} run(s) under other versions excluded.`,
    ],
    evidenceRefs: [`blast_radius:${b.id}`, ...b.affectedOrderIds.slice(0, 8).map((o) => `order:${o}`)],
    missingEvidence: b.dataGaps.slice(0, 5),
    limitations: ["Outcomes are scored against synthetic ground truth."],
    data: { blastRadiusId: b.id, exposed: b.totalExposedCount, incorrect: b.confirmedIncorrectCount, refundedIncorrectCents: ex.refundedIncorrectCents ?? 0 },
  };
}

export const SPECIALISTS = {
  BEHAVIOUR: behaviourSpecialist,
  CONFIGURATION: configurationSpecialist,
  IMPACT: impactSpecialist,
} as const;
