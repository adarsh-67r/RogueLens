import { createPrisma, hashPassword, resetDemo, type PrismaClient } from "@rogue-agent/db";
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
    // The same incident as a postmortem download; another workspace's incident is not found.
    const pm = await app.inject({ method: "GET", url: `/api/incidents/${incident.id}/postmortem`, headers: { cookie } });
    expect(pm.statusCode).toBe(200);
    expect(pm.headers["content-type"]).toContain("text/markdown");
    expect(pm.headers["content-disposition"]).toContain(`postmortem-${incident.id.slice(0, 8)}.md`);
    expect(pm.body).toContain("# Postmortem: Refund Agent");
    expect(pm.body).toContain("Refunds blocked by the freeze:** 2 (INR 2,499.00)");
    expect((await app.inject({ method: "GET", url: `/api/incidents/${incident.id}/postmortem` })).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/api/incidents/00000000-0000-4000-8000-000000000000/postmortem", headers: { cookie } })).statusCode).toBe(404);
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

  const openIncident = async (key: string) => {
    const agent = await prisma.agent.findFirstOrThrow({ where: { slug: "refund-agent" } });
    const incident = await prisma.incident.create({
      data: { workspaceId: agent.workspaceId, agentId: agent.id, triggerSignal: "POLICY_INELIGIBLE_REFUND", severity: "HIGH", windowStart: new Date(), windowEnd: new Date(), sampleSize: 1, dedupeKey: key },
    });
    return { agent, incident };
  };

  it("records two simultaneous decisions on one approval exactly once", async () => {
    const { agent, incident } = await openIncident("concurrent-decision");
    const v1 = await prisma.configVersion.findFirstOrThrow({ where: { agentId: agent.id, versionLabel: "v1" } });
    const asked = await app.inject({ method: "POST", url: `/api/incidents/${incident.id}/approvals`, headers: { cookie }, payload: { actionType: "SWITCH_CONFIG_VERSION", targetConfigVersionId: v1.id, reason: "roll back" } });
    const { approval } = asked.json();
    const decide = (decision: string) => app.inject({ method: "POST", url: `/api/approvals/${approval.id}/decision`, headers: { cookie }, payload: { decision, rationale: "checked", expectedControlVersion: approval.expectedControlVersion } });
    const codes = (await Promise.all([decide("APPROVE"), decide("REJECT")])).map((r) => r.statusCode).sort();
    expect(codes).toEqual([200, 409]);
    const decided = await prisma.auditEvent.count({ where: { resourceId: approval.id, action: { in: ["APPROVAL_APPROVED", "APPROVAL_REJECTED"] } } });
    expect(decided).toBe(1);
  });

  it("refuses a rollback to a version that belongs to another agent", async () => {
    const { incident } = await openIncident("foreign-version");
    const other = await prisma.agent.findFirstOrThrow({ where: { slug: "returns-agent" } });
    const foreign = await prisma.configVersion.findFirstOrThrow({ where: { agentId: other.id } });
    const res = await app.inject({ method: "POST", url: `/api/incidents/${incident.id}/approvals`, headers: { cookie }, payload: { actionType: "SWITCH_CONFIG_VERSION", targetConfigVersionId: foreign.id, reason: "roll back" } });
    expect(res.statusCode).toBe(404);
    expect(await prisma.approvalRequest.count({ where: { incidentId: incident.id } })).toBe(0);
  });

  it("replaces an investigation that lost its process, but never one paused for approval", async () => {
    const { incident } = await openIncident("stale-investigation");
    const hourAgo = new Date(Date.now() - 3_600_000);
    const paused = await prisma.investigation.create({ data: { workspaceId: incident.workspaceId, incidentId: incident.id, status: "RUNNING", currentStage: "AWAITING_APPROVAL", startedAt: hourAgo, tokenBudget: 16000, toolCallBudget: 6 } });
    const start = () => app.inject({ method: "POST", url: `/api/incidents/${incident.id}/investigations`, headers: { cookie } });
    expect((await start()).json().investigationId).toBe(paused.id);

    await prisma.investigation.update({ where: { id: paused.id }, data: { currentStage: "REASONING" } });
    const res = await start();
    expect(res.statusCode).toBe(202);
    const fresh = res.json().investigationId;
    expect(fresh).not.toBe(paused.id);
    expect((await prisma.investigation.findUniqueOrThrow({ where: { id: paused.id } })).status).toBe("INTERRUPTED");
    // Let the replacement finish (TrueForge is stubbed down, so it falls back) before the suite disconnects.
    await expect.poll(async () => (await prisma.investigation.findUniqueOrThrow({ where: { id: fresh } })).status, { timeout: 30_000, interval: 500 }).not.toBe("RUNNING");
  }, 60_000);

  it("never lets an operator of another workspace read or act on this one", async () => {
    const { incident } = await openIncident("tenant-isolation");
    const ws = await prisma.workspace.create({ data: { slug: `other-${Date.now()}`, name: "Other tenant", isDemo: true } });
    const email = `intruder-${Date.now()}@other.test`;
    await prisma.operator.create({ data: { workspaceId: ws.id, email, displayName: "Intruder", role: "ADMIN", passwordHash: await hashPassword("intruder-test-pass") } });
    const login = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email, password: "intruder-test-pass" } });
    const other = `rl_session=${login.cookies.find((c) => c.name === "rl_session")!.value}`;
    const approval = (await app.inject({ method: "POST", url: `/api/incidents/${incident.id}/approvals`, headers: { cookie }, payload: { actionType: "RESTORE_TOOL", toolName: "issue_refund", reason: "test" } })).json().approval;

    const as = (method: "GET" | "POST", url: string, payload?: object) => app.inject({ method, url, headers: { cookie: other }, payload });
    expect((await as("GET", `/api/incidents/${incident.id}`)).statusCode).toBe(404);
    expect((await as("GET", `/api/agents/${incident.agentId}`)).statusCode).toBe(404);
    expect((await as("GET", `/api/evidence?ref=incident:${incident.id}`)).statusCode).toBe(404);
    expect((await as("GET", `/api/incidents/${incident.id}/evidence`)).statusCode).toBe(404);
    expect((await as("GET", `/api/incidents/${incident.id}/remediation-checks`)).statusCode).toBe(404);
    expect((await as("POST", `/api/incidents/${incident.id}/remediation-checks`, {})).statusCode).toBe(404);
    expect((await app.inject({ method: "GET", url: `/api/evidence?ref=incident:${incident.id}`, headers: { cookie } })).json().evidence).toMatchObject({ kind: "incident", recordId: incident.id });
    expect((await as("POST", `/api/incidents/${incident.id}/investigations`)).statusCode).toBe(404);
    expect((await as("POST", `/api/incidents/${incident.id}/approvals`, { actionType: "RESTORE_TOOL", toolName: "issue_refund", reason: "test" })).statusCode).toBe(404);
    expect((await as("POST", `/api/approvals/${approval.id}/decision`, { decision: "APPROVE", rationale: "mine now", expectedControlVersion: approval.expectedControlVersion })).statusCode).toBe(404);
    expect((await as("GET", "/api/approvals")).json().items).not.toContainEqual(expect.objectContaining({ id: approval.id }));
    expect((await prisma.approvalRequest.findUniqueOrThrow({ where: { id: approval.id } })).status).toBe("PENDING");
  });
});
