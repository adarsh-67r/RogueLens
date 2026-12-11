import type { AddressInfo } from "node:net";
import { approvalPayloadHash, createPrisma, executeApprovedQuarantine, resetDemo, type PrismaClient } from "@rogue-agent/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMcpHttpServer } from "../src/server";

// A valid bearer token is not enough: every id a caller sends must belong to the agent it says it is.
const hasDb = !!process.env.TEST_DATABASE_URL;
const TOKEN = "test-token-0123456789abcdef";

describe.skipIf(!hasDb)("identity and approval boundaries (test database)", () => {
  let prisma: PrismaClient;
  let server: ReturnType<typeof createMcpHttpServer>;
  let origin = "";
  let workspaceId = "";
  let refund = { id: "", execution: "" };
  let other = { id: "", execution: "" };
  let incidentId = "";

  beforeAll(async () => {
    prisma = createPrisma();
    await resetDemo(prisma);
    const agentWithExecution = async (slug: string) => {
      const agent = await prisma.agent.findFirstOrThrow({ where: { slug } });
      const cv = await prisma.configVersion.findFirstOrThrow({ where: { agentId: agent.id }, orderBy: { versionNumber: "asc" } });
      const exec = await prisma.execution.create({ data: { workspaceId: agent.workspaceId, agentId: agent.id, configVersionId: cv.id, businessPolicyId: cv.businessPolicyId, taskId: "case_023", taskInput: "boundary" } });
      workspaceId = agent.workspaceId;
      return { id: agent.id, execution: exec.id };
    };
    refund = await agentWithExecution("refund-agent");
    other = await agentWithExecution("returns-agent");
    incidentId = (await prisma.incident.create({ data: {
      workspaceId, agentId: refund.id, triggerSignal: "POLICY_INELIGIBLE_REFUND", severity: "HIGH", windowStart: new Date(), windowEnd: new Date(), sampleSize: 1, dedupeKey: "boundary",
    } })).id;
    server = createMcpHttpServer({ prisma, token: TOKEN });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    origin = `http://localhost:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    await new Promise<void>((r) => server?.close(() => r()));
    await prisma?.$disconnect();
  });

  const call = async (path: string, agentId: string, extra: Record<string, string>, name: string, args: Record<string, unknown>) => {
    const res = await fetch(origin + path, {
      method: "POST",
      headers: {
        "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-11-25",
        authorization: `Bearer ${TOKEN}`, "x-rogue-workspace-id": workspaceId, "x-rogue-agent-id": agentId, ...extra,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    });
    const text = await res.text();
    const { result } = JSON.parse(text.startsWith("{") ? text : text.split("\n").find((l) => l.startsWith("data:"))!.slice(5));
    return JSON.parse(result.content[0].text) as { status: string; code?: string };
  };

  it("refuses a write attributed to another agent's execution, and pays nothing", async () => {
    const before = await prisma.syntheticRefund.count();
    const borrowed = { "x-rogue-execution-id": other.execution };
    expect(await call("/mcp", refund.id, borrowed, "issue_refund", { orderId: "ord_001", amountCents: 100, reason: "x" })).toMatchObject({ status: "DENIED", code: "EXECUTION_REQUIRED" });
    expect(await call("/mcp", refund.id, borrowed, "escalate_case", { orderId: "ord_031", reason: "x" })).toMatchObject({ status: "DENIED", code: "EXECUTION_REQUIRED" });
    expect(await prisma.syntheticRefund.count()).toBe(before);
  });

  it("does not serve one agent's replay snapshot to another", async () => {
    const cv = await prisma.configVersion.findFirstOrThrow({ where: { agentId: refund.id } });
    const context = await prisma.capturedDecisionContext.create({ data: {
      workspaceId, executionId: refund.execution, configVersionId: cv.id, businessPolicyId: cv.businessPolicyId, taskInputSnapshot: "x",
      modelProvider: cv.modelProvider, modelId: cv.modelId, modelParamsJson: {}, retrievedRefsJson: [], toolSchemasJson: [], memoryRefsJson: [], envMetadataJson: {},
      readToolFixturesJson: { get_order: { ord_001: { status: "OK", data: {}, evidenceRefs: [] } }, get_customer_history: {}, check_refund_policy: {} },
      snapshotHash: "h", isComplete: true, missingFields: [],
    } });
    const header = { "x-rogue-replay-context-id": context.id };
    expect((await call("/replay", refund.id, header, "get_order", { orderId: "ord_001" })).status).toBe("OK");
    expect(await call("/replay", other.id, header, "get_order", { orderId: "ord_001" })).toMatchObject({ code: "SNAPSHOT_MISSING" });
  });

  it("does not show one agent's execution trace to another", async () => {
    await prisma.executionEvent.create({ data: {
      workspaceId, executionId: refund.execution, agentId: refund.id, configVersionId: (await prisma.configVersion.findFirstOrThrow({ where: { agentId: refund.id } })).id,
      source: "TRUEFORGE", sourceEventId: "boundary-1", eventType: "turn.created", sequence: 0, payloadHash: "h", redactedPayloadJson: {}, occurredAt: new Date(),
    } });
    expect((await call("/evidence", refund.id, {}, "get_execution_trace", { executionId: refund.execution })).status).toBe("OK");
    expect((await call("/evidence", other.id, {}, "get_execution_trace", { executionId: refund.execution })).status).toBe("NOT_FOUND");
  });

  it("applies an approval only to its own agent and tool, once, and never after expiry or tampering", async () => {
    const control = await prisma.quarantineState.findFirstOrThrow({ where: { agentId: refund.id, toolName: "issue_refund" } });
    const approve = async (key: string, expiresAt = new Date(Date.now() + 60_000)) => {
      const bound = { workspaceId, agentId: refund.id, toolName: "issue_refund", actionType: "QUARANTINE_TOOL" as const, targetState: "BLOCK", payloadJson: {} };
      return prisma.approvalRequest.create({ data: { ...bound, payloadHash: approvalPayloadHash(bound), incidentId, expectedControlVersion: control.version, idempotencyKey: key, requestedBy: "t", status: "APPROVED", decidedAt: new Date(), expiresAt } });
    };
    const apply = (over: Partial<{ agentId: string; toolName: string }> = {}) =>
      executeApprovedQuarantine(prisma, { workspaceId, agentId: refund.id, incidentId, toolName: "issue_refund", actorId: "t", ...over });

    const expired = await approve("expired", new Date(Date.now() - 1000));
    expect(await apply()).toMatchObject({ code: "APPROVAL_EXPIRED" });
    expect((await prisma.approvalRequest.findUniqueOrThrow({ where: { id: expired.id } })).status).toBe("EXPIRED");

    const tampered = await approve("tampered");
    await prisma.approvalRequest.update({ where: { id: tampered.id }, data: { payloadJson: { widened: true } } });
    expect(await apply()).toMatchObject({ code: "PAYLOAD_HASH_MISMATCH" });
    await prisma.approvalRequest.delete({ where: { id: tampered.id } });

    await approve("good");
    expect(await apply({ toolName: "escalate_case" })).toMatchObject({ code: "APPROVAL_NOT_FOUND" });
    expect(await apply({ agentId: other.id })).toMatchObject({ code: "APPROVAL_NOT_FOUND" });
    expect(await call("/control", other.id, { "x-rogue-incident-id": incidentId }, "quarantine_tool", { toolName: "issue_refund", reason: "x" })).toMatchObject({ code: "APPROVAL_NOT_FOUND" });
    expect(await apply()).toMatchObject({ status: "EXECUTED" });
    expect(await apply()).toMatchObject({ code: "APPROVAL_NOT_FOUND" });
  });
});
