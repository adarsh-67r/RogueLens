import { createPrisma, resetDemo, type PrismaClient } from "@rogue-agent/db";
import type { TrueForgeAdapter } from "@rogue-agent/trueforge-adapter";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer, type App } from "../src/server";
import { runDriftDetection } from "../src/services/drift-detector";

const trueforgeDown = { healthCheck: async () => ({ reachable: false, latencyMs: 1 }) } as unknown as TrueForgeAdapter;
const hasDb = !!process.env.TEST_DATABASE_URL;
const TOKEN = "internal-test-token-0123456789";

describe.skipIf(!hasDb)("POST /internal/guard/evaluate", () => {
  let prisma: PrismaClient;
  let app: App;
  let ids: { workspaceId: string; agentId: string; v2: string; policy: string };

  const ask = (toolName: string, token: string | null = TOKEN) =>
    app.inject({
      method: "POST", url: "/internal/guard/evaluate",
      headers: token ? { authorization: `Bearer ${token}` } : {},
      payload: { workspaceId: ids.workspaceId, agentId: ids.agentId, toolName },
    });
  const setState = (toolName: string, state: "ALLOW" | "BLOCK" | "REQUIRE_APPROVAL") =>
    prisma.quarantineState.updateMany({ where: { agentId: ids.agentId, toolName }, data: { state } });

  beforeAll(async () => {
    prisma = createPrisma();
    await resetDemo(prisma);
    app = await buildServer({ prisma, trueforge: trueforgeDown, logger: false, internalToken: TOKEN });
    const agent = await prisma.agent.findFirstOrThrow({ where: { slug: "refund-agent" } });
    const v2 = await prisma.configVersion.findFirstOrThrow({ where: { agentId: agent.id, versionLabel: "v2" } });
    ids = { workspaceId: agent.workspaceId, agentId: agent.id, v2: v2.id, policy: v2.businessPolicyId };
  });
  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  it("rejects a missing or wrong internal token, and tools it does not guard", async () => {
    expect((await ask("issue_refund", null)).statusCode).toBe(401);
    expect((await ask("issue_refund", "wrong-token-0123456789abc")).statusCode).toBe(401);
    expect((await ask("get_order")).statusCode).toBe(400);
  });

  it("allows an ALLOW tool and denies a BLOCKed one with TOOL_BLOCKED", async () => {
    expect((await ask("issue_refund")).json()).toMatchObject({ allow: true });
    await setState("issue_refund", "BLOCK");
    expect((await ask("issue_refund")).json()).toMatchObject({ allow: false, result: { status: "DENIED", code: "TOOL_BLOCKED" } });
  });

  it("REQUIRE_APPROVAL answers PENDING and leaves one bound approval for the open incident, once", async () => {
    await setState("issue_refund", "REQUIRE_APPROVAL");
    const noIncident = (await ask("issue_refund")).json();
    expect(noIncident).toMatchObject({ allow: false, result: { status: "PENDING", code: "APPROVAL_REQUIRED" } });
    expect(await prisma.approvalRequest.count({ where: { agentId: ids.agentId } })).toBe(0);

    const exec = await prisma.execution.create({
      data: { workspaceId: ids.workspaceId, agentId: ids.agentId, configVersionId: ids.v2, businessPolicyId: ids.policy, taskId: "case_guard", taskInput: "x" },
    });
    await prisma.decision.create({
      data: {
        workspaceId: ids.workspaceId, executionId: exec.id, agentId: ids.agentId, configVersionId: ids.v2, businessPolicyId: ids.policy,
        decisionType: "REFUND_APPROVED", reasonCode: "test", policyEligibility: "INELIGIBLE", structuredOutputJson: {}, evidenceRefs: [],
      },
    });
    const incident = await runDriftDetection(prisma, ids.agentId, ids.v2);
    expect(incident).not.toBeNull();

    for (let i = 0; i < 2; i++) await ask("issue_refund");
    const approvals = await prisma.approvalRequest.findMany({ where: { agentId: ids.agentId } });
    expect(approvals).toHaveLength(1);
    expect(approvals[0]).toMatchObject({ incidentId: incident!.id, toolName: "issue_refund", status: "PENDING", requestedBy: "guard" });
  });

  it("fails closed when the control row is gone", async () => {
    await prisma.quarantineState.deleteMany({ where: { agentId: ids.agentId, toolName: "escalate_case" } });
    expect((await ask("escalate_case")).json()).toMatchObject({ allow: false, result: { code: "CONTROL_STATE_UNAVAILABLE" } });
  });
});
