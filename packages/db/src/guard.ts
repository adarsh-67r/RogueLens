import type { ToolEvidenceResult } from "@rogue-agent/shared";
import type { PrismaClient } from "./generated/client";

export type GuardOutcome =
  | { allow: true; controlVersion: number }
  | { allow: false; result: ToolEvidenceResult; breaker?: { totalCents: number; limitCents: number; tripped: boolean; stateId: string } };

export const SPEND_WINDOW_MS = 10 * 60_000;

/**
 * docs/architecture.md §7.4 steps 2–4: the decision made before every guarded write. Fails closed: a
 * missing row or an unreadable database means DENY. Served to the MCP server by the API
 * (POST /internal/guard/evaluate), so the MCP process holds no control-state logic of its own.
 */
export async function evaluateGuard(
  prisma: PrismaClient, who: { workspaceId: string; agentId: string }, toolName: string, opts: { refundLimitCents?: number } = {},
): Promise<GuardOutcome> {
  let state;
  try {
    state = await prisma.quarantineState.findFirst({
      where: { workspaceId: who.workspaceId, agentId: who.agentId, toolName },
    });
  } catch {
    state = undefined;
  }
  const ref = [`quarantine:${who.agentId}:${toolName}`];
  if (!state) {
    return {
      allow: false,
      result: { status: "DENIED", code: "CONTROL_STATE_UNAVAILABLE", message: `No readable control state for ${toolName}; denied (fail closed).`, evidenceRefs: ref },
    };
  }
  if (state.state === "BLOCK") {
    return {
      allow: false,
      result: { status: "DENIED", code: "TOOL_BLOCKED", message: `${toolName} is quarantined for this agent.`, evidenceRefs: [...ref, `quarantine_version:${state.version}`] },
    };
  }
  if (state.state === "REQUIRE_APPROVAL") {
    return {
      allow: false,
      result: { status: "PENDING", code: "APPROVAL_REQUIRED", message: `${toolName} needs human approval; nothing was changed.`, evidenceRefs: [...ref, `quarantine_version:${state.version}`] },
    };
  }
  if (toolName === "issue_refund" && opts.refundLimitCents) {
    const tripped = await tripSpendBreaker(prisma, who, state, opts.refundLimitCents);
    if (tripped) return tripped;
  }
  return { allow: true, controlVersion: state.version };
}

/**
 * Spend circuit breaker: a fixed rule, no model. Once this agent's refunds in the last 10 minutes reach the limit, the
 * tool moves to REQUIRE_APPROVAL, so further refunds wait for a human even before an investigation finishes. It only
 * ever tightens ALLOW; a freeze (BLOCK) is decided before it runs.
 */
async function tripSpendBreaker(
  prisma: PrismaClient, who: { workspaceId: string; agentId: string },
  state: { id: string; version: number }, limitCents: number,
): Promise<GuardOutcome | null> {
  const recent = await prisma.syntheticRefund.findMany({
    where: { workspaceId: who.workspaceId, createdAt: { gte: new Date(Date.now() - SPEND_WINDOW_MS) }, executionId: { not: null } },
    select: { amountCents: true, executionId: true },
  });
  const mine = new Set((await prisma.execution.findMany({
    where: { id: { in: recent.map((r) => r.executionId!) }, agentId: who.agentId }, select: { id: true },
  })).map((e) => e.id));
  const totalCents = recent.filter((r) => mine.has(r.executionId!)).reduce((sum, r) => sum + r.amountCents, 0);
  if (totalCents < limitCents) return null;

  const rupees = (c: number) => `INR ${(c / 100).toLocaleString("en-IN")}`;
  const reason = `Spend limit: ${rupees(totalCents)} refunded in 10 minutes (limit ${rupees(limitCents)}).`;
  // Only the request that moves the row from this version trips it (the caller then audits and opens the incident);
  // a concurrent one sees count 0 and just waits. The MCP server allows the guard 3 s, so nothing slow happens here.
  const moved = await prisma.quarantineState.updateMany({
    where: { id: state.id, version: state.version, state: "ALLOW" },
    data: { state: "REQUIRE_APPROVAL", version: { increment: 1 }, reason, effectiveAt: new Date() },
  });
  return {
    allow: false,
    breaker: { totalCents, limitCents, tripped: moved.count > 0, stateId: state.id },
    result: { status: "PENDING", code: "APPROVAL_REQUIRED", message: `issue_refund needs human approval. ${reason}`, evidenceRefs: [`quarantine:${who.agentId}:issue_refund`, `quarantine_version:${state.version + 1}`] },
  };
}
