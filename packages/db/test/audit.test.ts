import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appendAudit } from "../src/audit";
import { createPrisma } from "../src/client";
import type { PrismaClient } from "../src/generated/client";

describe.skipIf(!process.env.TEST_DATABASE_URL)("audit hash chain", () => {
  let prisma: PrismaClient;
  let workspaceId = "";
  beforeAll(async () => {
    prisma = createPrisma();
    const ws = await prisma.workspace.create({ data: { name: "Audit chain test", slug: `audit-chain-${Date.now()}` } });
    workspaceId = ws.id;
  });
  afterAll(async () => {
    await prisma.auditEvent.deleteMany({ where: { workspaceId } });
    await prisma.workspace.delete({ where: { id: workspaceId } });
    await prisma.$disconnect();
  });

  it("stays one unbroken chain when events are appended concurrently", async () => {
    await Promise.all(Array.from({ length: 12 }, (_, k) =>
      appendAudit(prisma, { workspaceId, actorType: "SYSTEM", action: `TEST_${k}`, resourceType: "Test" })));
    const events = await prisma.auditEvent.findMany({ where: { workspaceId }, orderBy: [{ occurredAt: "asc" }, { id: "asc" }] });
    expect(events).toHaveLength(12);
    expect(events[0].previousEventHash).toBeNull();
    for (let k = 1; k < events.length; k++) expect(events[k].previousEventHash).toBe(events[k - 1].eventHash);
  });
});
