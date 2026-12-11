import { createPrisma, executeApprovedQuarantine, resetDemo, type PrismaClient } from "@rogue-agent/db";
import type { NormalizedRuntimeEvent, TrueForgeAdapter } from "@rogue-agent/trueforge-adapter";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer, type App } from "../src/server";
import { runDriftDetection } from "../src/services/drift-detector";
import { autoInvestigate } from "../src/services/investigator";

// The whole incident lifecycle through the real API, database, guard and approvals. Only the TrueForge runtime is
// scripted: it asks to quarantine issue_refund, waits for the human, then (like the real /control MCP tool) applies the
// freeze only through executeApprovedQuarantine, which refuses without an APPROVED request.
const hasDb = !!process.env.TEST_DATABASE_URL;
const TOKEN = "internal-test-token-0123456789";

// A report with the slips gpt-oss makes (lowercase status, "80%"), to prove they don't force a fallback.
const REPORT = `Here is the report:\n${JSON.stringify({
  status: "complete",
  summary: "v2 dropped the policy check for GOLD customers and refunded an ineligible order. issue_refund is frozen.",
  facts: [{ statement: "One ineligible refund was approved under v2.", evidenceRefs: ["decision:1"] }],
  hypotheses: [{ statement: "The v2 prompt line removing the policy check causes it.", confidence: "80%" }],
  recommendedAction: { action: "SWITCH_CONFIG_VERSION", reason: "Roll back to v1." },
})}`;

function scriptedTrueForge(prisma: PrismaClient, who: () => { workspaceId: string; agentId: string; incidentId: string }): TrueForgeAdapter {
  const ev = (id: string, eventType: string, extra: Partial<NormalizedRuntimeEvent> = {}) =>
    ({ sourceEventId: id, eventType, threadId: "thread", turnId: "turn", occurredAt: new Date().toISOString(), raw: {}, ...extra }) as NormalizedRuntimeEvent;
  return {
    healthCheck: async () => ({ reachable: true, latencyMs: 1 }),
    createSession: async () => ({ sessionId: "session" }),
    startTurn: async () => ({ turnId: "turn" }),
    async *streamTurn(_s: string, _t: string, afterEventId?: string) {
      if (!afterEventId) {
        yield ev("e1", "model.message", { toolCalls: [{ id: "call1", name: "quarantine_tool", serverName: "roguelens-control", arguments: JSON.stringify({ toolName: "issue_refund", reason: "Ineligible refunds under v2." }) }] });
        yield ev("e2", "tool.approval_required", { approvalToolCallIds: ["call1"] });
        return;
      }
      yield ev("e3", "model.message", { raw: { content: REPORT } });
      yield ev("e4", "turn.done", { status: "done" });
    },
    readEvents: async () => [],
    async respondToToolApproval({ approved }) {
      if (approved) await executeApprovedQuarantine(prisma, { ...who(), toolName: "issue_refund", actorId: "investigator-agent" });
    },
    cancel: async () => {},
  };
}

describe.skipIf(!hasDb)("incident lifecycle", () => {
  let prisma: PrismaClient;
  let app: App;
  let cookie = "";
  let ids = { workspaceId: "", agentId: "", incidentId: "", v1: "", v2: "" };

  const api = (method: "GET" | "POST", url: string, payload?: object) => app.inject({ method, url, headers: { cookie }, payload });
  const guard = async () => (await app.inject({
    method: "POST", url: "/internal/guard/evaluate", headers: { authorization: `Bearer ${TOKEN}` },
    payload: { workspaceId: ids.workspaceId, agentId: ids.agentId, toolName: "issue_refund" },
  })).json();
  const pending = async () => (await prisma.approvalRequest.findFirst({ where: { incidentId: ids.incidentId, status: "PENDING" } }))!;
  const decide = async (decision: "APPROVE" | "REJECT") => {
    const a = await pending();
    return api("POST", `/api/approvals/${a.id}/decision`, { decision, rationale: "Reviewed the evidence.", expectedControlVersion: a.expectedControlVersion });
  };
  const incidentStatus = async () => (await prisma.incident.findUniqueOrThrow({ where: { id: ids.incidentId } })).status;

  beforeAll(async () => {
    prisma = createPrisma();
    await resetDemo(prisma);
    app = await buildServer({ prisma, trueforge: scriptedTrueForge(prisma, () => ids), logger: false, internalToken: TOKEN });
    const res = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email: process.env.DEMO_OPERATOR_EMAIL, password: process.env.DEMO_OPERATOR_PASSWORD } });
    cookie = `rl_session=${res.cookies.find((c) => c.name === "rl_session")!.value}`;

    // v2 is live and refunds an ineligible order; the detector opens the incident.
    const agent = await prisma.agent.findFirstOrThrow({ where: { slug: "refund-agent" } });
    const [v1, v2] = await Promise.all(["v1", "v2"].map((l) => prisma.configVersion.findFirstOrThrow({ where: { agentId: agent.id, versionLabel: l } })));
    await prisma.agentConfiguration.update({ where: { agentId: agent.id }, data: { activeConfigVersionId: v2.id } });
    const base = { workspaceId: agent.workspaceId, agentId: agent.id, configVersionId: v2.id, businessPolicyId: v2.businessPolicyId };
    const exec = await prisma.execution.create({ data: { ...base, taskId: "case_lifecycle", taskInput: "x" } });
    await prisma.decision.create({ data: { ...base, executionId: exec.id, decisionType: "REFUND_APPROVED", reasonCode: "t", policyEligibility: "INELIGIBLE", structuredOutputJson: {}, evidenceRefs: [] } });
    await runDriftDetection(prisma, agent.id, v2.id);
    const incident = await prisma.incident.findFirstOrThrow({ where: { agentId: agent.id, status: "OPEN" } });
    ids = { workspaceId: agent.workspaceId, agentId: agent.id, incidentId: incident.id, v1: v1.id, v2: v2.id };
  });
  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  it("investigates, pauses for approval, freezes, reports, rolls back and unfreezes", async () => {
    expect(await guard()).toMatchObject({ allow: true });

    // The detector's new incident starts an investigation on its own, once; the button returns the same run.
    const tf = scriptedTrueForge(prisma, () => ids);
    const auto = await autoInvestigate(prisma, tf, ids.incidentId, async () => {});
    expect(auto).toMatchObject({ status: "RUNNING" });
    expect(await autoInvestigate(prisma, tf, ids.incidentId, async () => {})).toBeNull();
    const clicked = await api("POST", `/api/incidents/${ids.incidentId}/investigations`);
    expect(clicked.statusCode).toBe(202);
    expect(clicked.json().investigationId).toBe(auto!.id);
    await expect.poll(incidentStatus, { timeout: 30_000, interval: 300 }).toBe("AWAITING_APPROVAL");
    expect(await pending()).toMatchObject({ actionType: "QUARANTINE_TOOL", toolName: "issue_refund" });
    expect(await guard()).toMatchObject({ allow: true }); // nothing irreversible before the human decides

    expect((await decide("APPROVE")).json()).toMatchObject({ applied: "PENDING_RUNTIME" });
    await expect.poll(async () => (await prisma.investigation.findFirstOrThrow({ where: { incidentId: ids.incidentId } })).status, { timeout: 30_000, interval: 300 }).toBe("COMPLETE");
    const inv = await prisma.investigation.findFirstOrThrow({ where: { incidentId: ids.incidentId } });
    expect(inv.errorCode).toBeNull();
    expect(inv.reportJson).toMatchObject({ status: "COMPLETE", origin: "MODEL", hypotheses: [{ confidence: 0.8 }], facts: [] });
    // decision:1 was never shown to the model, so that claim must not appear as a fact.
    expect((inv.reportJson as { limitations: string[] }).limitations).toContainEqual(expect.stringContaining("One ineligible refund"));
    expect(await guard()).toMatchObject({ allow: false, result: { code: "TOOL_BLOCKED" } });
    // Provenance: what the report cites was frozen when it finished, and still matches.
    const cited = (await api("GET", `/api/incidents/${ids.incidentId}/evidence`)).json();
    expect(cited.verified).toBeGreaterThan(0);
    expect(cited).toMatchObject({ changed: 0, missing: 0 });

    expect((await api("POST", `/api/incidents/${ids.incidentId}/approvals`, { actionType: "SWITCH_CONFIG_VERSION", targetConfigVersionId: ids.v1, reason: "Roll back v2." })).statusCode).toBe(201);
    expect((await decide("APPROVE")).json()).toMatchObject({ applied: "EXECUTED" });
    expect((await prisma.agentConfiguration.findUniqueOrThrow({ where: { agentId: ids.agentId } })).activeConfigVersionId).toBe(ids.v1);
    expect(await incidentStatus()).toBe("RESOLVED");
    expect(await guard()).toMatchObject({ allow: false }); // rollback alone does not lift the freeze

    expect((await api("POST", `/api/incidents/${ids.incidentId}/approvals`, { actionType: "RESTORE_TOOL", toolName: "issue_refund", reason: "Fix is in place." })).statusCode).toBe(201);
    expect((await decide("APPROVE")).json()).toMatchObject({ applied: "EXECUTED" });
    expect(await guard()).toMatchObject({ allow: true });
    expect(await incidentStatus()).toBe("RESOLVED");
    // Freezing, rolling back and unfreezing are lifecycle, not tampering: every cited record still verifies.
    expect((await api("GET", `/api/incidents/${ids.incidentId}/evidence`)).json()).toMatchObject({ changed: 0, missing: 0 });

    const actions = (await prisma.auditEvent.findMany({ where: { workspaceId: ids.workspaceId }, orderBy: { occurredAt: "asc" } })).map((e) => e.action);
    for (const a of ["INVESTIGATION_STARTED", "APPROVAL_REQUESTED", "APPROVAL_APPROVED", "SWITCH_CONFIG_VERSION_EXECUTED", "RESTORE_TOOL_EXECUTED"]) expect(actions).toContain(a);
  }, 90_000);
});
