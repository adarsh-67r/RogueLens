import type { Prisma, PrismaClient } from "./generated/client";
import { sha256Json } from "./hash";
import { redact } from "@rogue-agent/shared";

type Tx = PrismaClient | Prisma.TransactionClient;

export interface AuditInput {
  workspaceId: string;
  actorType: "OPERATOR" | "SYSTEM" | "AGENT" | "MCP_GUARD";
  actorId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  before?: unknown;
  after?: unknown;
  evidenceRefs?: string[];
  correlationId?: string | null;
}

/**
 * Append-only, hash-chained audit log: each event's hash covers the previous one, so editing or
 * deleting a past row breaks every hash after it. Pass a transaction client to commit atomically.
 */
export async function appendAudit(db: Tx, input: AuditInput) {
  const previous = await db.auditEvent.findFirst({
    where: { workspaceId: input.workspaceId },
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
    select: { eventHash: true },
  });
  const occurredAt = new Date();
  const body = {
    workspaceId: input.workspaceId,
    actorType: input.actorType,
    actorId: input.actorId ?? null,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId ?? null,
    beforeStateJson: input.before === undefined ? null : redact(input.before),
    afterStateJson: input.after === undefined ? null : redact(input.after),
    evidenceRefs: input.evidenceRefs ?? [],
    correlationId: input.correlationId ?? null,
    previousEventHash: previous?.eventHash ?? null,
    occurredAt: occurredAt.toISOString(),
  };
  const eventHash = sha256Json(body);
  return db.auditEvent.create({
    data: {
      ...body,
      beforeStateJson: (body.beforeStateJson ?? undefined) as Prisma.InputJsonValue | undefined,
      afterStateJson: (body.afterStateJson ?? undefined) as Prisma.InputJsonValue | undefined,
      occurredAt,
      eventHash,
    },
  });
}
