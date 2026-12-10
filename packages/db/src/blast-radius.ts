import type { Prisma, PrismaClient } from "./generated/client";

/**
 * docs/architecture.md §7.3. Deterministic: which executions ran under the suspect config version since
 * its release, and which of those are confirmed wrong. Pre-release and other-version runs are excluded
 * and counted. Persists an immutable BlastRadiusResult snapshot.
 */
export async function computeBlastRadius(prisma: PrismaClient, incidentId: string) {
  const incident = await prisma.incident.findUniqueOrThrow({ where: { id: incidentId } });
  if (!incident.suspectConfigVersionId) throw new Error("Incident has no suspect config version.");
  const suspect = await prisma.configVersion.findUniqueOrThrow({ where: { id: incident.suspectConfigVersionId } });

  const [included, otherVersionCount, preReleaseCount] = await Promise.all([
    prisma.execution.findMany({
      where: { agentId: incident.agentId, configVersionId: suspect.id, startedAt: { gte: suspect.releasedAt } },
      include: { decisions: { include: { outcomes: true } } },
      orderBy: { startedAt: "asc" },
    }),
    prisma.execution.count({ where: { agentId: incident.agentId, configVersionId: { not: suspect.id } } }),
    prisma.execution.count({ where: { agentId: incident.agentId, configVersionId: suspect.id, startedAt: { lt: suspect.releasedAt } } }),
  ]);

  let flagged = 0, incorrect = 0, corrected = 0, unknown = 0, refundedIncorrectCents = 0, refundedIncorrectCount = 0;
  const affectedOrderIds = new Set<string>();
  const dataGaps: string[] = [];
  for (const e of included) {
    const decision = e.decisions[0];
    const outcome = decision?.outcomes[0];
    if (!decision || !outcome || outcome.outcomeState === "UNKNOWN") {
      unknown++;
      dataGaps.push(`execution:${e.id} has no ${decision ? "business outcome" : "decision"} (${e.status})`);
      continue;
    }
    if (decision.policyEligibility === "AMBIGUOUS") flagged++;
    if (outcome.outcomeState === "HUMAN_REVERSED") corrected++;
    if (outcome.outcomeState === "CONFIRMED_INCORRECT" || outcome.outcomeState === "HUMAN_REVERSED") {
      incorrect++;
      if (decision.orderId) affectedOrderIds.add(decision.orderId);
      // A refund the guard blocked has no amount: wrong, but no money moved.
      if (decision.decisionType === "REFUND_APPROVED" && outcome.amountCents) {
        refundedIncorrectCents += outcome.amountCents;
        refundedIncorrectCount++;
      }
    }
  }

  const times = included.map((e) => e.startedAt.getTime());
  return prisma.blastRadiusResult.create({
    data: {
      workspaceId: incident.workspaceId,
      incidentId,
      suspectConfigVersionId: suspect.id,
      suspectPolicyId: suspect.businessPolicyId,
      windowStart: times.length ? new Date(Math.min(...times)) : suspect.releasedAt,
      windowEnd: times.length ? new Date(Math.max(...times)) : new Date(),
      totalExposedCount: included.length,
      flaggedCount: flagged,
      confirmedIncorrectCount: incorrect,
      correctedCount: corrected,
      unknownOutcomeCount: unknown,
      includedExecutionIds: included.map((e) => e.id),
      affectedOrderIds: [...affectedOrderIds],
      sharedAgentIds: [],
      exclusionsJson: {
        otherConfigVersionRuns: otherVersionCount,
        preReleaseRuns: preReleaseCount,
        refundedIncorrectCents,
        refundedIncorrectCount,
        criteria: `configVersion = ${suspect.versionLabel} AND startedAt >= ${suspect.releasedAt.toISOString()}`,
      } as Prisma.InputJsonValue,
      dataGaps,
    },
  });
}
