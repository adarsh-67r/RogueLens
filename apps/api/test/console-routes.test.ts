import { createPrisma, resetDemo, type PrismaClient } from "@rogue-agent/db";
import type { TrueForgeAdapter } from "@rogue-agent/trueforge-adapter";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer, type App } from "../src/server";

const trueforgeDown = { healthCheck: async () => ({ reachable: false, latencyMs: 1 }) } as unknown as TrueForgeAdapter;
const hasDb = !!process.env.TEST_DATABASE_URL;

describe.skipIf(!hasDb)("settings and replay routes", () => {
  let prisma: PrismaClient;
  let app: App;
  let cookie = "";

  beforeAll(async () => {
    prisma = createPrisma();
    await resetDemo(prisma);
    app = await buildServer({ prisma, trueforge: trueforgeDown, logger: false });
    const res = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email: process.env.DEMO_OPERATOR_EMAIL, password: process.env.DEMO_OPERATOR_PASSWORD } });
    cookie = `rl_session=${res.cookies.find((c) => c.name === "rl_session")!.value}`;
  });
  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  it("settings needs a session and returns thresholds without secrets", async () => {
    expect((await app.inject({ method: "GET", url: "/api/settings" })).statusCode).toBe(401);
    const res = await app.inject({ method: "GET", url: "/api/settings", headers: { cookie } });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.baselines[0].thresholdsJson.policyIneligibleRefund.minCount).toBe(1);
    expect(body.demoMode).toBe(true);
    expect(["ok", "down"]).toContain(body.mcp);
    expect(res.body).not.toMatch(/gsk_|postgres(ql)?:\/\/|Bearer/);
  });

  it("overview lists decisions with the execution and case each one came from", async () => {
    const agent = await prisma.agent.findFirstOrThrow({ where: { slug: "refund-agent" } });
    const v2 = await prisma.configVersion.findFirstOrThrow({ where: { agentId: agent.id, versionLabel: "v2" } });
    const exec = await prisma.execution.create({
      data: { workspaceId: agent.workspaceId, agentId: agent.id, configVersionId: v2.id, businessPolicyId: v2.businessPolicyId, taskId: "case_ledger", taskInput: "x" },
    });
    await prisma.decision.create({
      data: {
        workspaceId: agent.workspaceId, executionId: exec.id, agentId: agent.id, configVersionId: v2.id, businessPolicyId: v2.businessPolicyId,
        decisionType: "REFUND_APPROVED", reasonCode: "test", policyEligibility: "INELIGIBLE", structuredOutputJson: {}, evidenceRefs: [],
      },
    });
    const res = await app.inject({ method: "GET", url: "/api/overview", headers: { cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.json().decisions).toContainEqual(expect.objectContaining({
      executionId: exec.id, taskId: "case_ledger", configVersionId: v2.id, decisionType: "REFUND_APPROVED", policyEligibility: "INELIGIBLE",
    }));
  });

  it("incident outcome reports detection, containment and refunds blocked since the freeze", async () => {
    const agent = await prisma.agent.findFirstOrThrow({ where: { slug: "refund-agent" } });
    const v2 = await prisma.configVersion.findFirstOrThrow({ where: { agentId: agent.id, versionLabel: "v2" } });
    const base = { workspaceId: agent.workspaceId, agentId: agent.id, configVersionId: v2.id, businessPolicyId: v2.businessPolicyId };
    const exec = await prisma.execution.create({ data: { ...base, taskId: "case_outcome", taskInput: "x" } });
    const badAt = new Date(Date.now() - 60_000);
    await prisma.decision.create({ data: { ...base, executionId: exec.id, decisionType: "REFUND_APPROVED", reasonCode: "t", policyEligibility: "INELIGIBLE", structuredOutputJson: {}, evidenceRefs: [], decidedAt: badAt } });
    const incident = await prisma.incident.create({
      data: { workspaceId: agent.workspaceId, agentId: agent.id, triggerSignal: "POLICY_INELIGIBLE_REFUND", severity: "HIGH", windowStart: badAt, windowEnd: badAt, sampleSize: 1, dedupeKey: "outcome-test", suspectConfigVersionId: v2.id, createdAt: new Date(badAt.getTime() + 2_000) },
    });
    const containedAt = new Date(badAt.getTime() + 30_000);
    await prisma.approvalRequest.create({
      data: { workspaceId: agent.workspaceId, incidentId: incident.id, agentId: agent.id, toolName: "issue_refund", actionType: "QUARANTINE_TOOL", targetState: "BLOCK", payloadJson: {}, payloadHash: "h", expectedControlVersion: 1, idempotencyKey: "outcome-test", requestedBy: "t", status: "EXECUTED", executedAt: containedAt, expiresAt: new Date(Date.now() + 60_000) },
    });
    const call = (amountCents: number, calledAt: Date) => prisma.toolCall.create({
      data: { workspaceId: agent.workspaceId, agentId: agent.id, executionId: exec.id, toolName: "issue_refund", toolSchemaVersion: "1", accessClass: "GUARDED_WRITE", redactedInputJson: { orderId: "ord_x", amountCents, reason: "t" }, guardDecision: "BLOCK", calledAt },
    });
    await call(150000, new Date(containedAt.getTime() + 5_000));
    await call(99900, new Date(containedAt.getTime() + 9_000));
    await call(77700, new Date(containedAt.getTime() - 5_000)); // before the freeze: not counted

    const res = await app.inject({ method: "GET", url: `/api/incidents/${incident.id}`, headers: { cookie } });
    expect(res.statusCode).toBe(200);
    const o = res.json().outcome;
    expect(new Date(o.firstBadAt).getTime()).toBe(badAt.getTime());
    expect(new Date(o.containedAt).getTime()).toBe(containedAt.getTime());
    expect(o).toMatchObject({ blockedAttempts: 2, blockedCents: 249900 });

    const overview = await app.inject({ method: "GET", url: "/api/overview", headers: { cookie } });
    expect(overview.json().outcome).toMatchObject({ blockedAttempts: 2, blockedCents: 249900 });
  });

  it("an incomplete snapshot replays as INCONCLUSIVE without touching TrueForge", async () => {
    const agent = await prisma.agent.findFirstOrThrow({ where: { slug: "refund-agent" } });
    const v2 = await prisma.configVersion.findFirstOrThrow({ where: { agentId: agent.id, versionLabel: "v2" } });
    const exec = await prisma.execution.create({
      data: { workspaceId: agent.workspaceId, agentId: agent.id, configVersionId: v2.id, businessPolicyId: v2.businessPolicyId, taskId: "case_missing", taskInput: "x" },
    });
    await prisma.capturedDecisionContext.create({
      data: {
        workspaceId: agent.workspaceId, executionId: exec.id, configVersionId: v2.id, businessPolicyId: v2.businessPolicyId, taskInputSnapshot: "x",
        modelProvider: "groq", modelId: v2.modelId, modelParamsJson: {}, retrievedRefsJson: [], readToolFixturesJson: {}, toolSchemasJson: {},
        memoryRefsJson: [], envMetadataJson: {}, snapshotHash: "h", isComplete: false, missingFields: ["retrievedRefs"],
      },
    });
    const incident = await prisma.incident.create({
      data: {
        workspaceId: agent.workspaceId, agentId: agent.id, triggerSignal: "POLICY_INELIGIBLE_REFUND", severity: "HIGH", windowStart: new Date(), windowEnd: new Date(),
        sampleSize: 1, dedupeKey: "route-test", suspectConfigVersionId: v2.id,
      },
    });
    const start = await app.inject({ method: "POST", url: `/api/incidents/${incident.id}/replays`, headers: { cookie }, payload: { sourceExecutionId: exec.id } });
    expect(start.statusCode).toBe(202);
    expect(start.json().resultClass).toBe("INCONCLUSIVE");

    const view = await app.inject({ method: "GET", url: `/api/replays/${start.json().replayId}`, headers: { cookie } });
    expect(view.statusCode).toBe(200);
    expect(view.json()).toMatchObject({ running: false, replay: { resultClass: "INCONCLUSIVE", runs: [] }, context: { isComplete: false } });
    expect(view.json().versions.map((v: { versionLabel: string }) => v.versionLabel).sort()).toEqual(["v1", "v2"]);

    const inc = await app.inject({ method: "GET", url: `/api/incidents/${incident.id}`, headers: { cookie } });
    expect(inc.json().incident.replayCases).toHaveLength(1);
  });

  it("an incident with no snapshotted wrong decision says so", async () => {
    const incident = await prisma.incident.findFirstOrThrow({ where: { dedupeKey: "route-test" } });
    await prisma.replayCase.deleteMany({});
    await prisma.capturedDecisionContext.deleteMany({});
    const res = await app.inject({ method: "POST", url: `/api/incidents/${incident.id}/replays`, headers: { cookie }, payload: {} });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe("EVIDENCE_MISSING");
  });

  it.each([
    ["APPROVE", "ALLOW"],
    ["REJECT", "BLOCK"],
  ])("an unfreeze after rollback, on %s, leaves the tool %s and the incident resolved", async (decision, state) => {
    const agent = await prisma.agent.findFirstOrThrow({ where: { slug: "refund-agent" } });
    const where = { workspaceId: agent.workspaceId, agentId: agent.id, toolName: "issue_refund" };
    await prisma.quarantineState.updateMany({ where, data: { state: "BLOCK" } });
    const incident = await prisma.incident.create({
      data: { workspaceId: agent.workspaceId, agentId: agent.id, triggerSignal: "POLICY_INELIGIBLE_REFUND", severity: "HIGH", windowStart: new Date(), windowEnd: new Date(), sampleSize: 1, dedupeKey: `unfreeze-${decision}`, status: "RESOLVED", resolvedAt: new Date() },
    });

    const asked = await app.inject({ method: "POST", url: `/api/incidents/${incident.id}/approvals`, headers: { cookie }, payload: { actionType: "RESTORE_TOOL", toolName: "issue_refund", reason: "Fix is in place." } });
    expect(asked.statusCode).toBe(201);
    const { approval } = asked.json();
    const res = await app.inject({ method: "POST", url: `/api/approvals/${approval.id}/decision`, headers: { cookie }, payload: { decision, rationale: "checked", expectedControlVersion: approval.expectedControlVersion } });

    expect(res.statusCode).toBe(200);
    expect((await prisma.quarantineState.findFirstOrThrow({ where })).state).toBe(state);
    expect((await prisma.incident.findUniqueOrThrow({ where: { id: incident.id } })).status).toBe("RESOLVED");
  });
});
