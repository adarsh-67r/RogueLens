import { createPrisma, resetDemo, type PrismaClient } from "@rogue-agent/db";
import type { TrueForgeAdapter } from "@rogue-agent/trueforge-adapter";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer, type App } from "../src/server";

// The spend circuit breaker: a fixed rule, no model. Past the refund limit in the window, issue_refund needs approval.
const trueforgeDown = { healthCheck: async () => ({ reachable: false, latencyMs: 1 }) } as unknown as TrueForgeAdapter;
const hasDb = !!process.env.TEST_DATABASE_URL;
const TOKEN = "internal-test-token-0123456789";

describe.skipIf(!hasDb)("spend circuit breaker", () => {
  let prisma: PrismaClient;
  let app: App;
  let ids: { workspaceId: string; agentId: string; otherAgentId: string };
  const previousLimit = process.env.REFUND_BREAKER_INR;

  const ask = () =>
    app.inject({
      method: "POST", url: "/internal/guard/evaluate", headers: { authorization: `Bearer ${TOKEN}` },
      payload: { workspaceId: ids.workspaceId, agentId: ids.agentId, toolName: "issue_refund" },
    });
  let n = 0;
  const refund = async (agentId: string, rupees: number, minutesAgo = 0) => {
    const agent = await prisma.agent.findUniqueOrThrow({ where: { id: agentId }, include: { configuration: true } });
    const cv = await prisma.configVersion.findFirstOrThrow({ where: { agentId } });
    const exec = await prisma.execution.create({
      data: { workspaceId: agent.workspaceId, agentId, configVersionId: cv.id, businessPolicyId: cv.businessPolicyId, taskId: `case_breaker_${n}`, taskInput: "x" },
    });
    await prisma.syntheticRefund.create({
      data: { workspaceId: agent.workspaceId, orderId: "ord_001", amountCents: rupees * 100, idempotencyKey: `breaker-${n++}`, executionId: exec.id, createdAt: new Date(Date.now() - minutesAgo * 60_000) },
    });
  };
  const state = async () => (await prisma.quarantineState.findFirstOrThrow({ where: { agentId: ids.agentId, toolName: "issue_refund" } })).state;

  beforeAll(async () => {
    process.env.REFUND_BREAKER_INR = "1000";
    process.env.AUTO_INVESTIGATE = "false"; // the investigation itself is covered in lifecycle.test.ts
    prisma = createPrisma();
    await resetDemo(prisma);
    app = await buildServer({ prisma, trueforge: trueforgeDown, logger: false, internalToken: TOKEN });
    const agent = await prisma.agent.findFirstOrThrow({ where: { slug: "refund-agent" } });
    const other = await prisma.agent.findFirstOrThrow({ where: { slug: "returns-agent" } });
    ids = { workspaceId: agent.workspaceId, agentId: agent.id, otherAgentId: other.id };
  });
  afterAll(async () => {
    delete process.env.AUTO_INVESTIGATE;
    if (previousLimit === undefined) delete process.env.REFUND_BREAKER_INR;
    else process.env.REFUND_BREAKER_INR = previousLimit;
    await app?.close();
    await prisma?.$disconnect();
  });

  it("allows refunds under the limit; old refunds and other agents' refunds don't count", async () => {
    await refund(ids.agentId, 600);
    await refund(ids.agentId, 5000, 20); // outside the 10-minute window
    await refund(ids.otherAgentId, 5000);
    expect((await ask()).json()).toMatchObject({ allow: true });
    expect(await state()).toBe("ALLOW");
  });

  it("past the limit, moves issue_refund to needs-approval, opens one incident and one approval, once", async () => {
    await refund(ids.agentId, 600); // ₹1,200 in the window, limit ₹1,000
    for (let i = 0; i < 2; i++) {
      expect((await ask()).json()).toMatchObject({ allow: false, result: { status: "PENDING", code: "APPROVAL_REQUIRED" } });
    }
    expect(await state()).toBe("REQUIRE_APPROVAL");
    // Recorded just after the guard answers, so the MCP server's 3 s budget is never spent on bookkeeping.
    await expect.poll(() => prisma.approvalRequest.count({ where: { agentId: ids.agentId } }), { timeout: 20_000, interval: 300 }).toBe(1);
    expect(await prisma.auditEvent.count({ where: { action: "SPEND_BREAKER_TRIPPED" } })).toBe(1);
    const incidents = await prisma.incident.findMany({ where: { agentId: ids.agentId, status: { notIn: ["RESOLVED", "DISMISSED"] } } });
    expect(incidents).toMatchObject([{ triggerSignal: "SPEND_LIMIT", severity: "HIGH" }]);
    const approvals = await prisma.approvalRequest.findMany({ where: { agentId: ids.agentId } });
    expect(approvals).toMatchObject([{ actionType: "RESTORE_TOOL", toolName: "issue_refund", status: "PENDING", incidentId: incidents[0].id, requestedBy: "spend-breaker" }]);
  });

  it("never weakens a freeze", async () => {
    await prisma.quarantineState.updateMany({ where: { agentId: ids.agentId, toolName: "issue_refund" }, data: { state: "BLOCK" } });
    expect((await ask()).json()).toMatchObject({ allow: false, result: { code: "TOOL_BLOCKED" } });
    expect(await state()).toBe("BLOCK");
  });
});
