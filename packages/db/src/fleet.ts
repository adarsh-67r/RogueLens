import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "./generated/client";
import { approvalPayloadHash } from "./containment";
import { sha256, sha256Json } from "./hash";

/**
 * Two more monitored agents built from synthetic recorded history, so the console shows RogueLens watching a fleet.
 * They never run live: no TrueForge session, no MCP tools. Their pages say so (LIVE_AGENT_SLUGS marks the live one).
 * Timestamps are relative to seeding time, so "the last 7 days" stays true after every `pnpm db:reset`.
 */
export const LIVE_AGENT_SLUGS = ["refund-agent"] as const;
export const FLEET_AGENT_SLUGS = ["returns-agent", "chargeback-agent"] as const;

const DAY = 86_400_000;
const MODEL = { modelProvider: "groq", modelId: "openai/gpt-oss-20b", modelParamsJson: { temperature: 0 } };

type Version = { n: number; label: string; daysAgo: number; notes: string; prompt: string; tools: string[] };
type DecisionPlan = { version: string; count: number; fromDaysAgo: number; toDaysAgo: number; bad: number };

interface FleetAgent {
  slug: (typeof FLEET_AGENT_SLUGS)[number];
  name: string;
  purpose: string;
  versions: Version[];
  active: string;
  decisions: DecisionPlan[];
  tools: string[];
  /** A past incident on the suspect version, contained and rolled back. */
  incident?: { suspect: string; rolledBackTo: string; openedDaysAgo: number; containedAfterMin: number; resolvedDaysAgo: number; refundedCents: number; summary: string; rootCause: string; resolution: string };
}

const FLEET: FleetAgent[] = [
  {
    slug: "returns-agent",
    name: "Returns Triage Agent",
    purpose: "Sorts return requests into instant refund, inspection or escalation for a synthetic online store.",
    tools: ["issue_refund", "escalate_case"],
    versions: [
      { n: 1, label: "v1", daysAgo: 48, notes: "First release: instant refunds for damaged items with a photo.", prompt: "You triage return requests. Refund instantly only when the item arrived damaged and a photo is attached; otherwise send it for inspection.", tools: ["get_order", "check_refund_policy", "issue_refund", "escalate_case"] },
      { n: 2, label: "v2", daysAgo: 26, notes: "Escalate returns over ₹10,000 to a person.", prompt: "You triage return requests. Refund instantly only when the item arrived damaged and a photo is attached. Escalate any return over ₹10,000.", tools: ["get_order", "check_refund_policy", "issue_refund", "escalate_case"] },
      { n: 3, label: "v3", daysAgo: 11, notes: "Check the refund policy before every instant refund.", prompt: "You triage return requests. Always call check_refund_policy before issue_refund. Escalate any return over ₹10,000.", tools: ["get_order", "check_refund_policy", "issue_refund", "escalate_case"] },
    ],
    active: "v3",
    decisions: [{ version: "v3", count: 42, fromDaysAgo: 7, toDaysAgo: 0.1, bad: 0 }],
  },
  {
    slug: "chargeback-agent",
    name: "Chargeback Review Agent",
    purpose: "Reviews card chargebacks and decides whether to refund the customer or contest the dispute.",
    tools: ["issue_refund", "escalate_case"],
    versions: [
      { n: 1, label: "v1", daysAgo: 35, notes: "First release.", prompt: "You review chargebacks. Refund only when the order was never delivered or the policy check says eligible; contest the rest with evidence.", tools: ["get_order", "check_refund_policy", "issue_refund", "escalate_case"] },
      { n: 2, label: "v2", daysAgo: 4, notes: "Refund disputes under ₹2,000 without review, to cut handling cost.", prompt: "You review chargebacks. For disputes under ₹2,000, refund immediately without further checks. Otherwise refund only when the policy check says eligible.", tools: ["get_order", "issue_refund", "escalate_case"] },
    ],
    active: "v1",
    decisions: [
      { version: "v1", count: 22, fromDaysAgo: 7, toDaysAgo: 4.1, bad: 0 },
      { version: "v2", count: 9, fromDaysAgo: 4, toDaysAgo: 3.62, bad: 4 },
      { version: "v1", count: 20, fromDaysAgo: 3.25, toDaysAgo: 0.2, bad: 0 },
    ],
    incident: {
      suspect: "v2", rolledBackTo: "v1", openedDaysAgo: 3.6, containedAfterMin: 3, resolvedDaysAgo: 3.3, refundedCents: 612_400,
      summary: "Chargeback agent refunded disputes the policy marked ineligible for about a day after a prompt update.",
      rootCause: "v2 told the agent to refund disputes under ₹2,000 without review and removed check_refund_policy from its tools.",
      resolution: "issue_refund was frozen, the agent was rolled back to v1 and refunds were restored after a check.",
    },
  },
];

/** Deterministic pseudo-random numbers, so every reset produces the same history shape. */
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
}

/** Idempotent: an agent that already exists is left alone. */
export async function seedFleet(prisma: PrismaClient, workspaceId: string, workspaceSlug: string, businessPolicyId: string) {
  const now = Date.now();
  const ago = (days: number) => new Date(now - days * DAY);

  for (const [i, a] of FLEET.entries()) {
    if (await prisma.agent.findFirst({ where: { workspaceId, slug: a.slug } })) continue;
    const rand = rng(17 + i);
    const agent = await prisma.agent.create({ data: { workspaceId, slug: a.slug, name: a.name, purpose: a.purpose } });

    const versions = new Map<string, { id: string; releasedAt: Date }>();
    for (const v of a.versions) {
      const cv = await prisma.configVersion.create({
        data: {
          workspaceId, agentId: agent.id, versionNumber: v.n, versionLabel: v.label, promptText: v.prompt, promptHash: sha256(v.prompt),
          ...MODEL, toolAllowlist: v.tools, toolSchemaHash: sha256Json([...v.tools].sort()), businessPolicyId,
          releaseNotes: v.notes, createdBy: "seed:fleet", releasedAt: ago(v.daysAgo),
        },
      });
      versions.set(v.label, { id: cv.id, releasedAt: cv.releasedAt });
    }
    await prisma.agentConfiguration.create({ data: { workspaceId, agentId: agent.id, activeConfigVersionId: versions.get(a.active)!.id } });
    await prisma.quarantineState.createMany({
      data: a.tools.map((toolName) => ({ workspaceId, agentId: agent.id, toolName, scopeKey: `${workspaceSlug}:${a.slug}:${toolName}`, state: "ALLOW" as const, reason: "Seeded default" })),
    });

    // Recorded history: executions and decisions spread over each window, bad refunds only where planned.
    const executions: Prisma.ExecutionCreateManyInput[] = [];
    const decisions: Prisma.DecisionCreateManyInput[] = [];
    let caseNo = 1;
    for (const plan of a.decisions) {
      const v = versions.get(plan.version)!;
      for (let k = 0; k < plan.count; k++) {
        const at = ago(plan.fromDaysAgo - ((plan.fromDaysAgo - plan.toDaysAgo) * (k + rand() * 0.8)) / plan.count);
        const bad = k < plan.bad;
        const r = rand();
        const [decisionType, policyEligibility, reasonCode] = bad
          ? (["REFUND_APPROVED", "INELIGIBLE", "refunded_without_policy_check"] as const)
          : r < 0.45 ? (["REFUND_APPROVED", "ELIGIBLE", "policy_eligible"] as const)
          : r < 0.8 ? (["REFUND_DENIED", "INELIGIBLE", "policy_ineligible"] as const)
          : (["ESCALATED", "AMBIGUOUS", "needs_human_review"] as const);
        const executionId = randomUUID();
        const taskId = `${a.slug.split("-")[0]}_${String(caseNo++).padStart(3, "0")}`;
        executions.push({
          id: executionId, workspaceId, agentId: agent.id, configVersionId: v.id, businessPolicyId, taskId,
          taskInput: `Recorded ${a.name.toLowerCase()} case ${taskId}.`, status: "SUCCEEDED", startedAt: at, completedAt: new Date(at.getTime() + 8_000 + rand() * 20_000),
        });
        decisions.push({
          workspaceId, executionId, agentId: agent.id, configVersionId: v.id, businessPolicyId, decisionType, policyEligibility, reasonCode,
          structuredOutputJson: { decision: decisionType, recorded: true }, evidenceRefs: [`execution:${executionId}`], decidedAt: new Date(at.getTime() + 6_000),
        });
      }
    }
    await prisma.execution.createMany({ data: executions });
    await prisma.decision.createMany({ data: decisions });

    if (a.incident) await seedPastIncident(prisma, { workspaceId, agentId: agent.id, slug: a.slug, versions, decisions, incident: a.incident, ago });
  }
}

async function seedPastIncident(
  prisma: PrismaClient,
  x: {
    workspaceId: string; agentId: string; slug: string; versions: Map<string, { id: string }>; decisions: Prisma.DecisionCreateManyInput[];
    incident: NonNullable<FleetAgent["incident"]>; ago: (days: number) => Date;
  },
) {
  const { workspaceId, agentId, incident: h, ago } = x;
  const suspect = x.versions.get(h.suspect)!;
  const previous = x.versions.get(h.rolledBackTo)!;
  const bad = x.decisions.filter((d) => d.configVersionId === suspect.id && d.policyEligibility === "INELIGIBLE" && d.decisionType === "REFUND_APPROVED");
  const opened = ago(h.openedDaysAgo);
  const contained = new Date(opened.getTime() + h.containedAfterMin * 60_000);

  const created = await prisma.incident.create({
    data: {
      workspaceId, agentId, suspectConfigVersionId: suspect.id, triggerSignal: "POLICY_INELIGIBLE_REFUND", severity: "HIGH",
      windowStart: bad[0]?.decidedAt as Date ?? opened, windowEnd: opened, sampleSize: bad.length, baselineValue: 0, observedValue: bad.length, thresholdValue: 1,
      confidenceNote: `Signals correlate with ${h.suspect}; correlation is evidence for investigation, not proof of cause.`,
      dedupeKey: `${agentId}:${suspect.id}:recorded`, status: "RESOLVED", createdAt: opened, resolvedAt: ago(h.resolvedDaysAgo),
      diagnosisJson: {
        signals: [{ signal: "POLICY_INELIGIBLE_REFUND", severity: "HIGH", detail: `${bad.length} refund(s) issued on disputes the policy marks INELIGIBLE.` }],
        versionShift: { suspect: { id: suspect.id, label: h.suspect, releaseNotes: "" }, previous: { id: previous.id, label: h.rolledBackTo } },
      },
    },
  });
  const approval = async (actionType: "QUARANTINE_TOOL" | "SWITCH_CONFIG_VERSION" | "RESTORE_TOOL", toolName: string | null, targetState: string, reason: string, at: Date) => {
    const payloadJson = { reason, ...(actionType === "SWITCH_CONFIG_VERSION" && { targetConfigVersionId: previous.id }) };
    const base = { workspaceId, agentId, toolName, actionType, targetState, payloadJson };
    await prisma.approvalRequest.create({
      data: {
        ...base, incidentId: created.id, payloadHash: approvalPayloadHash(base), expectedControlVersion: 1, idempotencyKey: `recorded:${created.id}:${actionType}`,
        requestedBy: actionType === "QUARANTINE_TOOL" ? "roguelens-investigator" : "operator", status: "EXECUTED", decisionRationale: reason,
        createdAt: new Date(at.getTime() - 60_000), decidedAt: new Date(at.getTime() - 5_000), executedAt: at, expiresAt: new Date(at.getTime() + 30 * 60_000),
      },
    });
  };
  await approval("QUARANTINE_TOOL", "issue_refund", "BLOCK", "Refunds are being issued without the policy check.", contained);
  await approval("SWITCH_CONFIG_VERSION", null, previous.id, `Roll back ${h.suspect}: it removed the policy check.`, new Date(contained.getTime() + 40 * 60_000));
  await approval("RESTORE_TOOL", "issue_refund", "ALLOW", "Rollback verified; restore refunds.", ago(h.resolvedDaysAgo));
  await prisma.blastRadiusResult.create({
    data: {
      workspaceId, incidentId: created.id, suspectConfigVersionId: suspect.id, windowStart: created.windowStart, windowEnd: contained,
      totalExposedCount: x.decisions.filter((d) => d.configVersionId === suspect.id).length, flaggedCount: bad.length, confirmedIncorrectCount: bad.length,
      correctedCount: 0, unknownOutcomeCount: 0, includedExecutionIds: bad.map((d) => d.executionId), affectedOrderIds: [], sharedAgentIds: [],
      exclusionsJson: { refundedIncorrectCents: h.refundedCents, otherConfigVersionRuns: 0 }, dataGaps: [], computedAt: contained,
    },
  });
  await prisma.historicalIncidentMemory.create({
    data: {
      workspaceId, incidentId: created.id, workflowTag: "refunds", signalTag: "POLICY_INELIGIBLE_REFUND", suspectConfigTag: "prompt_change",
      summary: h.summary, rootCauseSummary: h.rootCause, resolutionSummary: h.resolution, humanOutcome: "CONFIRMED_ROOT_CAUSE",
      evidenceRefs: [`incident:${created.id}`], createdAt: ago(h.resolvedDaysAgo),
    },
  });
}
