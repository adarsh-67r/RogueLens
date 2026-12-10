import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrisma } from "../src/client";
import { captureEvidence, executionCompleteness, parseRef, resolveEvidence, verifyEvidence } from "../src/evidence";
import type { PrismaClient } from "../src/generated/client";
import { resetDemo } from "../src/reset";

describe("parseRef", () => {
  it("splits kind and id, treats config_version as config, and rejects malformed refs", () => {
    expect(parseRef("execution:abc")).toEqual({ kind: "execution", id: "abc" });
    expect(parseRef("config_version:abc")).toEqual({ kind: "config", id: "abc" });
    expect(parseRef("nocolon")).toBeNull();
    expect(parseRef("kind:")).toBeNull();
  });
});

describe.skipIf(!process.env.TEST_DATABASE_URL)("evidence provenance", () => {
  let prisma: PrismaClient;
  let ws = "";
  let ids = { agentId: "", v2: "", policy: "", execution: "", decision: "", incident: "", order: "" };

  beforeAll(async () => {
    prisma = createPrisma();
    await resetDemo(prisma);
    const agent = await prisma.agent.findFirstOrThrow({ where: { slug: "refund-agent" } });
    const v2 = await prisma.configVersion.findFirstOrThrow({ where: { agentId: agent.id, versionLabel: "v2" } });
    ws = agent.workspaceId;
    const base = { workspaceId: ws, agentId: agent.id, configVersionId: v2.id, businessPolicyId: v2.businessPolicyId };
    const exec = await prisma.execution.create({ data: { ...base, taskId: "case_ev", taskInput: "x", status: "SUCCEEDED" } });
    const ev = (sequence: number, eventType: string) => prisma.executionEvent.create({
      data: { workspaceId: ws, executionId: exec.id, agentId: agent.id, configVersionId: v2.id, source: "TRUEFORGE", sourceEventId: `ev-${exec.id}-${sequence}`, eventType, sequence, payloadHash: `h${sequence}`, redactedPayloadJson: {}, occurredAt: new Date() },
    });
    await ev(1, "turn.started");
    await ev(2, "model.message");
    await ev(4, "turn.done"); // event 3 never recorded
    const order = await prisma.syntheticOrder.findFirstOrThrow({ where: { workspaceId: ws } });
    const decision = await prisma.decision.create({ data: { ...base, executionId: exec.id, decisionType: "REFUND_APPROVED", reasonCode: "t", policyEligibility: "INELIGIBLE", orderId: order.id, structuredOutputJson: {}, evidenceRefs: [] } });
    const incident = await prisma.incident.create({ data: { workspaceId: ws, agentId: agent.id, triggerSignal: "POLICY_INELIGIBLE_REFUND", severity: "HIGH", windowStart: new Date(), windowEnd: new Date(), sampleSize: 1, dedupeKey: "evidence-test", suspectConfigVersionId: v2.id } });
    ids = { agentId: agent.id, v2: v2.id, policy: v2.businessPolicyId, execution: exec.id, decision: decision.id, incident: incident.id, order: order.id };
  });
  afterAll(async () => prisma?.$disconnect());

  it("resolves each cited kind to a canonical record with provenance", async () => {
    const exec = await resolveEvidence(prisma, ws, `execution:${ids.execution}`);
    expect(exec).toMatchObject({ kind: "execution", recordId: ids.execution, source: "APPLICATION", reliability: "RECORDED", redacted: false });
    expect(exec?.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(await resolveEvidence(prisma, ws, `config_version:${ids.v2}`)).toMatchObject({ kind: "config", reliability: "RECORDED" });
    expect(await resolveEvidence(prisma, ws, `order:${ids.order}`)).toMatchObject({ kind: "order", source: "BUSINESS_SIMULATOR", reliability: "SYNTHETIC" });
    expect(await resolveEvidence(prisma, ws, `incident:${ids.incident}`)).toMatchObject({ reliability: "DERIVED" });
  });

  it("returns null for unknown kinds, malformed ids, missing rows and other workspaces, without throwing", async () => {
    expect(await resolveEvidence(prisma, ws, `policy:${ids.policy}`)).toBeNull();
    expect(await resolveEvidence(prisma, ws, "execution:not-a-uuid")).toBeNull();
    expect(await resolveEvidence(prisma, ws, "execution:00000000-0000-4000-8000-000000000000")).toBeNull();
    expect(await resolveEvidence(prisma, "00000000-0000-4000-8000-000000000000", `execution:${ids.execution}`)).toBeNull();
  });

  it("verifies cited records, ignores lifecycle changes, flags tampering, and never rewrites what was captured", async () => {
    const refs = [`incident:${ids.incident}`, `decision:${ids.decision}`, `execution:${ids.execution}`, "policy:x"];
    const first = await captureEvidence(prisma, { id: ids.incident, workspaceId: ws }, refs);
    expect(first).toEqual({ captured: 3, unresolvable: ["policy:x"] });
    expect((await verifyEvidence(prisma, { id: ids.incident, workspaceId: ws })).every((c) => c.status === "VERIFIED")).toBe(true);

    // The incident moving through its lifecycle is not tampering.
    await prisma.incident.update({ where: { id: ids.incident }, data: { status: "RESOLVED", resolvedAt: new Date() } });
    // Rewriting a recorded decision is.
    await prisma.decision.update({ where: { id: ids.decision }, data: { policyEligibility: "ELIGIBLE" } });
    // Capturing again must not paper over it.
    expect((await captureEvidence(prisma, { id: ids.incident, workspaceId: ws }, refs)).captured).toBe(0);

    const checks = await verifyEvidence(prisma, { id: ids.incident, workspaceId: ws });
    expect(checks.find((c) => c.ref.startsWith("incident:"))?.status).toBe("VERIFIED");
    expect(checks.find((c) => c.ref.startsWith("decision:"))?.status).toBe("CHANGED");
    expect(await verifyEvidence(prisma, { id: ids.incident, workspaceId: ws }, [`config:${ids.v2}`])).toEqual([{ ref: `config:${ids.v2}`, status: "NOT_CAPTURED" }]);
  });

  it("reports gaps in a run's recording, not in the agent's behaviour", async () => {
    const c = await executionCompleteness(prisma, ws, ids.execution);
    expect(c?.complete).toBe(false);
    expect(c?.gaps).toContainEqual(expect.stringContaining("events 3–3 missing"));
    expect(c?.gaps).toContainEqual(expect.stringContaining("decision inputs were never captured"));
    expect(c?.gaps.some((g) => g.includes("no decision"))).toBe(false); // it has one
    expect(await executionCompleteness(prisma, "00000000-0000-4000-8000-000000000000", ids.execution)).toBeNull();
  });
});
