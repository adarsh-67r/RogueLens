import { computeBlastRadius, executionCompleteness, isTelemetryAgent, type PrismaClient } from "@rogue-agent/db";
import { diffConfigVersions, type SpecialistFinding } from "@rogue-agent/shared";

type Incident = { id: string; workspaceId: string; agentId: string; suspectConfigVersionId: string | null };
export type SpecialistResult = SpecialistFinding & { data: Record<string, unknown> };

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

async function versions(prisma: PrismaClient, incident: Incident) {
  if (!incident.suspectConfigVersionId) throw new Error("Incident names no suspect config version.");
  const include = { businessPolicy: { select: { versionLabel: true } } } as const;
  const suspect = await prisma.configVersion.findUniqueOrThrow({ where: { id: incident.suspectConfigVersionId }, include });
  const previous = await prisma.configVersion.findFirst({
    where: { agentId: incident.agentId, versionNumber: { lt: suspect.versionNumber } },
    orderBy: { versionNumber: "desc" },
    include,
  });
  return { suspect, previous };
}

/** Tool calls per run under one version: all there is to go on for an agent connected over the telemetry API. */
async function toolActivity(prisma: PrismaClient, incident: Incident, configVersionId: string) {
  const runs = await prisma.execution.findMany({ where: { agentId: incident.agentId, configVersionId }, include: { toolCalls: { orderBy: { calledAt: "asc" } } } });
  const calls = runs.flatMap((r) => r.toolCalls);
  const writes = calls.filter((c) => c.accessClass === "GUARDED_WRITE" && c.resultStatus === "SUCCESS");
  const repeats = new Map<string, { n: number; tool: string; run: string }>();
  for (const c of writes) {
    const key = `${c.executionId}|${c.toolName}|${JSON.stringify(c.redactedInputJson)}`;
    repeats.set(key, { n: (repeats.get(key)?.n ?? 0) + 1, tool: c.toolName, run: c.executionId });
  }
  const worst = [...repeats.values()].sort((a, b) => b.n - a.n)[0];
  return { runs, calls, writes, worst, duplicates: writes.length - repeats.size };
}

/** Behaviour analyst: how decisions under the suspect version differ from the previous one. */
export async function behaviourSpecialist(prisma: PrismaClient, incident: Incident): Promise<SpecialistResult> {
  const { suspect, previous } = await versions(prisma, incident);
  if (await isTelemetryAgent(prisma, incident.agentId)) {
    const s = await toolActivity(prisma, incident, suspect.id);
    const p = previous ? await toolActivity(prisma, incident, previous.id) : null;
    const agent = await prisma.agent.findUniqueOrThrow({ where: { id: incident.agentId }, select: { name: true } });
    const missing = p?.runs.length ? [] : ["No runs recorded under the previous config version to compare against."];
    return {
      status: missing.length ? "PARTIAL" : "SUCCEEDED",
      findings: [
        `${suspect.versionLabel}: ${s.runs.length} run(s), ${s.calls.length} tool call(s), ${s.writes.length} state-changing call(s).`,
        ...(s.worst ? [`One run called ${s.worst.tool} with identical input ${s.worst.n} time(s).`] : []),
        ...(p?.runs.length ? [`${previous!.versionLabel}: ${p.runs.length} run(s), at most ${p.worst?.n ?? 0} identical state-changing call(s) in a run.`] : []),
      ],
      evidenceRefs: s.runs.slice(0, 8).map((r) => `execution:${r.id}`), missingEvidence: missing,
      limitations: ["RogueLens sees only what the agent reports over its telemetry API."],
      data: { telemetry: true, agentName: agent.name, writeTool: s.worst?.tool, maxRepeats: s.worst?.n ?? 0, runsBefore: p?.runs.length ?? 0, repeatsBefore: p?.worst?.n ?? 0 },
    };
  }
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
  // Recording completeness of the runs this finding cites (not whether the agent behaved well).
  for (const ref of s.badExecutionRefs) {
    const c = await executionCompleteness(prisma, incident.workspaceId, ref.slice("execution:".length));
    if (c && !c.complete) missing.push(`${ref}: ${c.gaps.join("; ")}`);
  }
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
  const snap = (v: typeof suspect) => ({ ...v, businessPolicyLabel: v.businessPolicy.versionLabel });
  const diff = diffConfigVersions(snap(previous), snap(suspect));
  const added = diff.prompt.filter((l) => l.op === "add").map((l) => l.text.trim());
  const removed = diff.prompt.filter((l) => l.op === "remove").map((l) => l.text.trim());
  const show = (v: unknown) => (v === undefined ? "unset" : JSON.stringify(v));
  const findings = [
    `${suspect.versionLabel} released ${suspect.releasedAt.toISOString().slice(0, 10)}: "${suspect.releaseNotes}".`,
    diff.promptChanged
      ? `Prompt changed (${previous.promptHash.slice(0, 12)} → ${suspect.promptHash.slice(0, 12)}): ${added.length} line(s) added, ${removed.length} removed.`
      : "Prompt text is unchanged.",
    ...added.map((l) => `Added prompt line: "${l}"`),
    ...removed.map((l) => `Removed prompt line: "${l}"`),
    diff.model ? `Model changed: ${diff.model.before} → ${diff.model.after}.` : `Same model: ${suspect.modelProvider}/${suspect.modelId}.`,
    ...diff.params.map((c) => `Model parameter ${c.key}: ${show(c.before)} → ${show(c.after)}.`),
    ...diff.context.map((c) => `Runtime context ${c.key}: ${show(c.before)} → ${show(c.after)}.`),
    diff.tools.added.length || diff.tools.removed.length
      ? `Tool allowlist changed: added ${diff.tools.added.join(", ") || "none"}; removed ${diff.tools.removed.join(", ") || "none"}.`
      : "Tool allowlist is unchanged.",
    diff.policy ? `Business policy changed: ${diff.policy.before} → ${diff.policy.after}.` : `Same business policy (${suspect.businessPolicy.versionLabel}).`,
  ];
  if (diff.toolSchemaChanged) findings.push("Tool schema fingerprint changed between versions.");
  return {
    status: "SUCCEEDED", findings, evidenceRefs: [`config:${previous.id}`, `config:${suspect.id}`], missingEvidence: [],
    // shortcut in seed.ts: the schema fingerprint hashes tool names only, so an unchanged one doesn't prove identical schemas.
    limitations: ["Tool schemas are fingerprinted by tool name only; a changed argument schema would not show."],
    data: { previous: previous.versionLabel, suspect: suspect.versionLabel, previousId: previous.id, suspectId: suspect.id, added, removed, diff },
  };
}

/** Impact analyst: deterministic blast radius (§7.3). */
export async function impactSpecialist(prisma: PrismaClient, incident: Incident): Promise<SpecialistResult> {
  if (await isTelemetryAgent(prisma, incident.agentId)) {
    const { suspect } = await versions(prisma, incident);
    const s = await toolActivity(prisma, incident, suspect.id);
    return {
      status: "SUCCEEDED",
      findings: [`${s.duplicates} duplicate state-changing call(s) went through under ${suspect.versionLabel}.`],
      evidenceRefs: s.writes.slice(0, 8).map((c) => `tool_call:${c.id}`), missingEvidence: [],
      limitations: ["Whether the duplicate calls had an outside effect has to be checked in the system that received them."],
      data: { telemetry: true, duplicates: s.duplicates },
    };
  }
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
