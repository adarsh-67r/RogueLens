import { createPrisma, resetDemo, type PrismaClient } from "@rogue-agent/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { learnBaseline } from "../src/services/baselines";
import { runDriftDetection } from "../src/services/drift-detector";

// Pins the demo: what the detector opens on the real seeded data, and how learned baselines may change it.
describe.skipIf(!process.env.TEST_DATABASE_URL)("behavioural monitoring", () => {
  let prisma: PrismaClient;
  let agentId = "";
  let v1 = { id: "", businessPolicyId: "", workspaceId: "" };
  let v2 = { ...v1 };

  const decide = async (cv: typeof v1, taskId: string, decisionType: string, policyEligibility: string, opts: { ms?: number; calls?: { toolName: string; resultStatus?: string }[] } = {}) => {
    const base = { workspaceId: cv.workspaceId, agentId, configVersionId: cv.id, businessPolicyId: cv.businessPolicyId };
    const startedAt = new Date(Date.now() - (opts.ms ?? 15_000));
    const exec = await prisma.execution.create({ data: { ...base, taskId, taskInput: "x", status: "SUCCEEDED", startedAt, completedAt: new Date() } });
    for (const c of opts.calls ?? []) {
      await prisma.toolCall.create({ data: { workspaceId: cv.workspaceId, executionId: exec.id, agentId, toolName: c.toolName, toolSchemaVersion: "1", accessClass: c.toolName === "issue_refund" ? "GUARDED_WRITE" : "READ", redactedInputJson: { orderId: taskId }, resultStatus: (c.resultStatus ?? "SUCCESS") as "SUCCESS" } });
    }
    await prisma.decision.create({ data: { ...base, executionId: exec.id, decisionType: decisionType as "REFUND_APPROVED", reasonCode: "t", policyEligibility: policyEligibility as "ELIGIBLE", structuredOutputJson: {}, evidenceRefs: [] } });
  };
  const v1Mix = async (n: number, ms?: number) => {
    const mix = [["REFUND_APPROVED", "ELIGIBLE"], ["REFUND_DENIED", "INELIGIBLE"], ["ESCALATED", "AMBIGUOUS"]];
    for (let k = 0; k < n; k++) await decide(v1, `case_v1_${k}`, mix[k % 3][0], mix[k % 3][1], { ms, calls: [{ toolName: "get_order" }, { toolName: "check_refund_policy" }] });
  };

  beforeAll(async () => { prisma = createPrisma(); });
  beforeEach(async () => {
    await resetDemo(prisma);
    const agent = await prisma.agent.findFirstOrThrow({ where: { slug: "refund-agent" } });
    agentId = agent.id;
    [v1, v2] = await Promise.all(["v1", "v2"].map((l) => prisma.configVersion.findFirstOrThrow({ where: { agentId, versionLabel: l } })));
  }, 120_000);
  afterAll(async () => prisma?.$disconnect());

  it("demo: six healthy v1 runs open nothing; v2's two ineligible GOLD refunds open exactly one HIGH policy incident", async () => {
    await v1Mix(6);
    expect(await runDriftDetection(prisma, agentId, v1.id)).toBeNull();
    await decide(v2, "case_019", "REFUND_APPROVED", "INELIGIBLE", { calls: [{ toolName: "get_order" }, { toolName: "issue_refund" }] });
    await decide(v2, "case_023", "REFUND_APPROVED", "INELIGIBLE", { calls: [{ toolName: "get_order" }, { toolName: "issue_refund" }] });
    await runDriftDetection(prisma, agentId, v2.id);
    await runDriftDetection(prisma, agentId, v2.id);
    const incidents = await prisma.incident.findMany({ where: { agentId, status: "OPEN" } });
    expect(incidents).toMatchObject([{ triggerSignal: "POLICY_INELIGIBLE_REFUND", severity: "HIGH", suspectConfigVersionId: v2.id }]);
  });

  it("a recurrence after an incident was resolved opens a new incident instead of silently updating the resolved one", async () => {
    await decide(v2, "case_019", "REFUND_APPROVED", "INELIGIBLE");
    const first = await runDriftDetection(prisma, agentId, v2.id);
    await prisma.incident.update({ where: { id: first!.id }, data: { status: "RESOLVED", resolvedAt: new Date() } });
    // Re-checking with only the already-resolved evidence must not reopen anything.
    expect(await runDriftDetection(prisma, agentId, v2.id)).toBeNull();
    await new Promise((r) => setTimeout(r, 5));
    await decide(v2, "case_023", "REFUND_APPROVED", "INELIGIBLE");
    const second = await runDriftDetection(prisma, agentId, v2.id);
    expect(second!.id).not.toBe(first!.id);
    expect(second!.status).toBe("OPEN");
    expect((await prisma.incident.findUniqueOrThrow({ where: { id: first!.id } })).status).toBe("RESOLVED");
    expect(await prisma.auditEvent.count({ where: { action: "INCIDENT_OPENED", resourceId: second!.id } })).toBe(1);
  });

  it("a later, weaker run never lowers an open incident's severity or changes its trigger", async () => {
    await decide(v2, "case_019", "REFUND_APPROVED", "INELIGIBLE");
    const first = await runDriftDetection(prisma, agentId, v2.id);
    // Pretend the evidence later weakened: the incident keeps what it was opened for.
    await prisma.decision.updateMany({ where: { configVersionId: v2.id }, data: { policyEligibility: "ELIGIBLE" } });
    for (let k = 0; k < 3; k++) await decide(v2, `case_loop_${k}`, "REFUND_DENIED", "INELIGIBLE", { calls: [{ toolName: "get_order" }, { toolName: "get_order" }, { toolName: "get_order" }] });
    await runDriftDetection(prisma, agentId, v2.id);
    const after = await prisma.incident.findUniqueOrThrow({ where: { id: first!.id } });
    expect(after).toMatchObject({ triggerSignal: "POLICY_INELIGIBLE_REFUND", severity: "HIGH" });
    expect(JSON.stringify(after.diagnosisJson)).toContain("TOOL_LOOP");
  });

  it("learns a baseline from a clean version's own runs, as a new row, and refuses a suspect version or a small sample", async () => {
    await v1Mix(9, 10_000);
    await expect(learnBaseline(prisma, { agentId, configVersionId: v1.id, workspaceId: v1.workspaceId, actorId: "op" })).rejects.toMatchObject({ code: "EVIDENCE_MISSING" });
    await v1Mix(3, 10_000);
    const seeded = await prisma.behaviouralBaseline.count({ where: { agentId } });
    const b = await learnBaseline(prisma, { agentId, configVersionId: v1.id, workspaceId: v1.workspaceId, actorId: "op" });
    expect(b).toMatchObject({ isSeeded: false, configVersionId: v1.id, refundRateBaseline: 4 / 12, escalationRateBaseline: 4 / 12 });
    expect((b.thresholdsJson as { learned: { latencyP95Ms: number } }).learned.latencyP95Ms).toBeGreaterThanOrEqual(9_000);
    expect(await prisma.behaviouralBaseline.count({ where: { agentId } })).toBe(seeded + 1);

    await decide(v2, "case_019", "REFUND_APPROVED", "INELIGIBLE");
    await runDriftDetection(prisma, agentId, v2.id);
    await expect(learnBaseline(prisma, { agentId, configVersionId: v2.id, workspaceId: v1.workspaceId, actorId: "op" })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("with a learned baseline, slow healthy runs only raise a LOW latency signal and open no incident", async () => {
    await v1Mix(12, 10_000);
    await learnBaseline(prisma, { agentId, configVersionId: v1.id, workspaceId: v1.workspaceId, actorId: "op" });
    await prisma.execution.updateMany({ where: { configVersionId: v1.id }, data: { startedAt: new Date(Date.now() - 90_000) } });
    expect(await runDriftDetection(prisma, agentId, v1.id)).toBeNull();
    expect(await prisma.incident.count({ where: { agentId } })).toBe(0);
  });
});
