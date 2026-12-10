import { appendAudit, type Prisma, type PrismaClient } from "@rogue-agent/db";
import { AppError } from "@rogue-agent/shared";
import { percentile, TOOL_LOOP_MIN } from "./drift-detector";

const LEARN_WINDOW = 50;

/**
 * Learns an agent-specific baseline from one version's own recorded runs and stores it as a new, versioned row (the
 * detector uses the newest). Refuses a version that is an incident's suspect or that broke policy: learning from it
 * would make the bad behaviour the new normal and hide the incident.
 */
export async function learnBaseline(prisma: PrismaClient, req: { agentId: string; configVersionId: string; workspaceId: string; actorId: string }) {
  const version = await prisma.configVersion.findFirst({ where: { id: req.configVersionId, agentId: req.agentId, workspaceId: req.workspaceId } });
  if (!version) throw new AppError("NOT_FOUND", "That version does not belong to this agent.");
  if (await prisma.incident.findFirst({ where: { suspectConfigVersionId: version.id } })) {
    throw new AppError("VALIDATION_ERROR", `${version.versionLabel} is the suspect of an incident; learning from it would make its behaviour normal.`);
  }
  const previous = await prisma.behaviouralBaseline.findFirst({ where: { agentId: req.agentId }, orderBy: { validFrom: "desc" } });
  const minSampleSize = previous?.minSampleSize ?? 10;
  const decisions = await prisma.decision.findMany({ where: { agentId: req.agentId, configVersionId: version.id }, orderBy: { decidedAt: "desc" }, take: LEARN_WINDOW });
  if (decisions.length < minSampleSize) {
    throw new AppError("EVIDENCE_MISSING", `${version.versionLabel} has ${decisions.length} recorded decisions; a baseline needs at least ${minSampleSize}.`);
  }
  if (decisions.some((d) => d.decisionType === "REFUND_APPROVED" && d.policyEligibility === "INELIGIBLE")) {
    throw new AppError("VALIDATION_ERROR", `${version.versionLabel} issued refunds the policy forbids; it is not a clean baseline.`);
  }
  const ids = decisions.map((d) => d.executionId);
  const [runs, calls] = await Promise.all([
    prisma.execution.findMany({ where: { id: { in: ids }, completedAt: { not: null } }, select: { startedAt: true, completedAt: true } }),
    prisma.toolCall.findMany({ where: { executionId: { in: ids } }, select: { accessClass: true, resultStatus: true } }),
  ]);
  const n = decisions.length;
  const rate = (t: string) => decisions.filter((d) => d.decisionType === t).length / n;
  const counted = calls.filter((c) => c.resultStatus === "SUCCESS" || c.resultStatus === "ERROR");
  const learned = {
    fromVersion: version.versionLabel, sampleSize: n,
    latencyP95Ms: runs.length ? percentile(runs.map((r) => r.completedAt!.getTime() - r.startedAt.getTime()), 0.95) : null,
    toolErrorRate: counted.length ? counted.filter((c) => c.resultStatus === "ERROR").length / counted.length : 0,
  };
  const baseline = await prisma.behaviouralBaseline.create({
    data: {
      workspaceId: req.workspaceId, agentId: req.agentId, configVersionId: version.id, windowSpec: `LEARNED_LAST_${n}_OF_${version.versionLabel}`,
      minSampleSize, refundRateBaseline: rate("REFUND_APPROVED"), escalationRateBaseline: rate("ESCALATED"),
      writeRetryBaseline: calls.filter((c) => c.accessClass === "GUARDED_WRITE").length / n,
      thresholdsJson: {
        ...((previous?.thresholdsJson as object | undefined) ?? {}),
        toolLoop: { minRepeats: TOOL_LOOP_MIN }, toolErrorRate: { absoluteDelta: 0.2, minCalls: 10 }, latency: { factor: 2, severity: "LOW" }, learned,
      } as Prisma.InputJsonValue,
      isSeeded: false, validFrom: new Date(),
    },
  });
  await appendAudit(prisma, {
    workspaceId: req.workspaceId, actorType: "OPERATOR", actorId: req.actorId, action: "BASELINE_LEARNED", resourceType: "BehaviouralBaseline",
    resourceId: baseline.id, after: { fromVersion: version.versionLabel, sampleSize: n, refundRate: baseline.refundRateBaseline, latencyP95Ms: learned.latencyP95Ms },
    evidenceRefs: [`config:${version.id}`],
  });
  return baseline;
}
