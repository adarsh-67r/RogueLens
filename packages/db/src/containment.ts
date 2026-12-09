import { appendAudit } from "./audit";
import type { Prisma, PrismaClient } from "./generated/client";
import { sha256Json } from "./hash";

/** docs/architecture.md §7.5: the hash binds exactly what the human approved. */
export function approvalPayloadHash(a: {
  workspaceId: string;
  agentId: string;
  toolName: string | null;
  actionType: string;
  targetState: string;
  payloadJson: unknown;
}) {
  return sha256Json({
    workspaceId: a.workspaceId,
    agentId: a.agentId,
    toolName: a.toolName,
    actionType: a.actionType,
    targetState: a.targetState,
    payloadJson: a.payloadJson,
  });
}

export type ContainmentResult =
  | { status: "EXECUTED"; approvalId: string; controlVersion: number }
  | { status: "DENIED"; code: "APPROVAL_NOT_FOUND" | "APPROVAL_EXPIRED" | "PAYLOAD_HASH_MISMATCH"; message: string }
  | { status: "FAILED"; code: "CONTROL_VERSION_CONFLICT"; message: string };

/**
 * Applies an APPROVED quarantine. Refuses unless a human-approved, unexpired, hash-matching
 * ApprovalRequest exists, and only if the control row is still at the version the human saw
 * (optimistic lock). One transaction: QuarantineState, ApprovalRequest, Incident, AuditEvent.
 */
export async function executeApprovedQuarantine(
  prisma: PrismaClient,
  input: { workspaceId: string; agentId: string; incidentId: string; toolName: string; actorId: string },
): Promise<ContainmentResult> {
  const approval = await prisma.approvalRequest.findFirst({
    where: {
      workspaceId: input.workspaceId, agentId: input.agentId, incidentId: input.incidentId,
      toolName: input.toolName, actionType: "QUARANTINE_TOOL", status: "APPROVED",
    },
    orderBy: { decidedAt: "desc" },
  });
  if (!approval) return { status: "DENIED", code: "APPROVAL_NOT_FOUND", message: "No human-approved request for this action." };
  if (approval.expiresAt < new Date()) {
    await prisma.approvalRequest.update({ where: { id: approval.id }, data: { status: "EXPIRED" } });
    return { status: "DENIED", code: "APPROVAL_EXPIRED", message: "The approval expired before it was applied." };
  }
  if (approvalPayloadHash(approval) !== approval.payloadHash) {
    return { status: "DENIED", code: "PAYLOAD_HASH_MISMATCH", message: "Approved payload was altered." };
  }

  return prisma.$transaction(async (tx: Prisma.TransactionClient): Promise<ContainmentResult> => {
    const before = await tx.quarantineState.findFirst({ where: { workspaceId: input.workspaceId, agentId: input.agentId, toolName: input.toolName } });
    const updated = await tx.quarantineState.updateMany({
      where: { workspaceId: input.workspaceId, agentId: input.agentId, toolName: input.toolName, version: approval.expectedControlVersion },
      data: {
        state: "BLOCK", version: { increment: 1 }, incidentId: input.incidentId,
        approvedByOperatorId: approval.decidedByOperatorId, reason: approval.decisionRationale, effectiveAt: new Date(),
      },
    });
    if (updated.count === 0) {
      await tx.approvalRequest.update({ where: { id: approval.id }, data: { status: "FAILED", failureReason: "CONTROL_VERSION_CONFLICT" } });
      await appendAudit(tx, {
        workspaceId: input.workspaceId, actorType: "MCP_GUARD", actorId: input.actorId, action: "QUARANTINE_FAILED",
        resourceType: "ApprovalRequest", resourceId: approval.id, before, evidenceRefs: [`approval:${approval.id}`],
      });
      return { status: "FAILED", code: "CONTROL_VERSION_CONFLICT", message: "Control state changed after approval; request a fresh approval." };
    }
    await tx.approvalRequest.update({ where: { id: approval.id }, data: { status: "EXECUTED", executedAt: new Date() } });
    await tx.incident.update({ where: { id: input.incidentId }, data: { status: "CONTAINED" } });
    await appendAudit(tx, {
      workspaceId: input.workspaceId, actorType: "AGENT", actorId: input.actorId, action: "QUARANTINE_EXECUTED",
      resourceType: "QuarantineState", resourceId: before?.id, before: { state: before?.state, version: before?.version },
      after: { state: "BLOCK", version: approval.expectedControlVersion + 1 },
      evidenceRefs: [`approval:${approval.id}`, `incident:${input.incidentId}`],
    });
    return { status: "EXECUTED", approvalId: approval.id, controlVersion: approval.expectedControlVersion + 1 };
  });
}
