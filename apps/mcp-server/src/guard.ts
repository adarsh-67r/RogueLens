import type { PrismaClient } from "@rogue-agent/db";
import type { ToolEvidenceResult } from "@rogue-agent/shared";
import type { CallerIdentity } from "./identity";

export type GuardOutcome =
  | { allow: true; controlVersion: number }
  | { allow: false; result: ToolEvidenceResult };

/**
 * docs/architecture.md §7.4 steps 2–4. Runs before every guarded write. Fails closed: a missing row or
 * an unreadable database means DENY.
 * shortcut: reads QuarantineState directly and REQUIRE_APPROVAL creates no ApprovalRequest yet;
 * Phase 9 moves this behind POST /internal/guard/evaluate with the approval ledger and audit events.
 */
export async function evaluateGuard(prisma: PrismaClient, who: CallerIdentity, toolName: string): Promise<GuardOutcome> {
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
  return { allow: true, controlVersion: state.version };
}
