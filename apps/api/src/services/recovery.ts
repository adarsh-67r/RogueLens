import type { PrismaClient } from "@rogue-agent/db";
import { evaluateWriteAnomaly } from "./drift-detector";

/** Fewer runs than this after the fix prove nothing yet. */
export const MIN_RECOVERY_RUNS = 3;

export type Recovery = { state: "WAITING" | "HEALTHY" | "RECURRED"; since: Date; runs: number; bad: number };

export const judgeRecovery = (since: Date, runs: number, bad: number): Recovery =>
  ({ state: bad ? "RECURRED" : runs >= MIN_RECOVERY_RUNS ? "HEALTHY" : "WAITING", since, runs, bad });

/**
 * Did the fix work? Looks only at runs that started after the last approved rollback or unfreeze: a refund on an
 * ineligible order, or a state-changing call repeated in one run, means the problem came back. Read-only.
 */
export async function checkRecovery(
  prisma: PrismaClient,
  incident: { agentId: string; approvals: { actionType: string; status: string; executedAt: Date | null }[] },
): Promise<Recovery | null> {
  const fixes = incident.approvals.filter((a) => a.status === "EXECUTED" && a.executedAt && a.actionType !== "QUARANTINE_TOOL");
  if (!fixes.length) return null;
  const since = new Date(Math.max(...fixes.map((a) => a.executedAt!.getTime())));
  const runs = await prisma.execution.findMany({
    where: { agentId: incident.agentId, startedAt: { gt: since }, status: "SUCCEEDED" },
    select: { id: true, decisions: { select: { decisionType: true, policyEligibility: true } }, toolCalls: { select: { executionId: true, toolName: true, accessClass: true } } },
  });
  const badRuns = new Set(runs.filter((r) => r.decisions.some((d) => d.decisionType === "REFUND_APPROVED" && d.policyEligibility === "INELIGIBLE")).map((r) => r.id));
  for (const s of evaluateWriteAnomaly(runs.flatMap((r) => r.toolCalls))) for (const ref of s.evidenceRefs) badRuns.add(ref.slice("execution:".length));
  return judgeRecovery(since, runs.length, badRuns.size);
}
