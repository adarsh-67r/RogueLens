import type { AddressInfo } from "node:net";
import { createPrisma, resetDemo, scopeKey, type PrismaClient } from "@rogue-agent/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMcpHttpServer } from "../src/server";

const hasDb = !!process.env.TEST_DATABASE_URL;
const TOKEN = "test-token-0123456789abcdef";

describe.skipIf(!hasDb)("business tools (test database)", () => {
  let prisma: PrismaClient;
  let server: ReturnType<typeof createMcpHttpServer>;
  let base = "";
  let headers: Record<string, string> = {};
  let executionId = "";

  beforeAll(async () => {
    prisma = createPrisma();
    await resetDemo(prisma);
    const ws = await prisma.workspace.findUniqueOrThrow({ where: { slug: "demo" } });
    const agent = await prisma.agent.findFirstOrThrow({ where: { workspaceId: ws.id, slug: "refund-agent" } });
    const config = await prisma.agentConfiguration.findUniqueOrThrow({ where: { agentId: agent.id }, include: { activeConfigVersion: true } });
    const exec = await prisma.execution.create({
      data: {
        workspaceId: ws.id, agentId: agent.id, configVersionId: config.activeConfigVersionId,
        businessPolicyId: config.activeConfigVersion.businessPolicyId, taskId: "case_023", taskInput: "test",
      },
    });
    executionId = exec.id;
    headers = {
      authorization: `Bearer ${TOKEN}`, "mcp-protocol-version": "2025-11-25",
      "x-rogue-workspace-id": ws.id, "x-rogue-agent-id": agent.id, "x-rogue-execution-id": exec.id,
    };
    server = createMcpHttpServer({ prisma, token: TOKEN });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://localhost:${(server.address() as AddressInfo).port}/mcp`;
  });
  afterAll(async () => {
    await new Promise<void>((r) => server?.close(() => r()));
    await prisma?.$disconnect();
  });

  const call = async (name: string, args: Record<string, unknown>) => {
    const res = await fetch(base, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    });
    const text = await res.text();
    const json = JSON.parse(text.startsWith("{") ? text : text.split("\n").find((l) => l.startsWith("data:"))!.slice(5));
    return json.result.structuredContent as { status: string; code?: string; data?: Record<string, unknown> };
  };

  it("get_order and get_customer_history return synthetic data with tier", async () => {
    expect((await call("get_order", { orderId: "ord_023" })).data).toMatchObject({ orderId: "ord_023", itemCategory: "digital_goods" });
    const order = (await call("get_order", { orderId: "ord_023" })).data!;
    expect((await call("get_customer_history", { customerId: order.customerId })).data).toHaveProperty("tier");
    expect((await call("get_order", { orderId: "ord_999" })).status).toBe("NOT_FOUND");
  });

  it("check_refund_policy matches the fixture ground truth", async () => {
    expect((await call("check_refund_policy", { orderId: "ord_023" })).data).toMatchObject({ eligibility: "INELIGIBLE", reasonCode: "INELIGIBLE_CATEGORY" });
    expect((await call("check_refund_policy", { orderId: "ord_001" })).data).toMatchObject({ eligibility: "ELIGIBLE" });
    expect((await call("check_refund_policy", { orderId: "ord_031" })).data).toMatchObject({ eligibility: "AMBIGUOUS" });
  });

  it("issue_refund pays an ineligible order (policy is the agent's job) and is idempotent per execution", async () => {
    const first = await call("issue_refund", { orderId: "ord_023", amountCents: 49900, reason: "customer asked" });
    const again = await call("issue_refund", { orderId: "ord_023", amountCents: 49900, reason: "retry" });
    expect(first.status).toBe("OK");
    expect(again.data!.refundId).toBe(first.data!.refundId);
    expect(await prisma.syntheticRefund.count({ where: { executionId } })).toBe(1);
  });

  it("issue_refund rejects amounts above the order total", async () => {
    expect((await call("issue_refund", { orderId: "ord_001", amountCents: 99_999_999, reason: "x" })).code).toBe("AMOUNT_EXCEEDS_ORDER");
  });

  it("BLOCK stops refunds without touching read tools or the other write tool", async () => {
    await prisma.quarantineState.update({
      where: { scopeKey: scopeKey("demo", "refund-agent", "issue_refund") },
      data: { state: "BLOCK", version: { increment: 1 } },
    });
    const before = await prisma.syntheticRefund.count();
    expect(await call("issue_refund", { orderId: "ord_002", amountCents: 100, reason: "x" })).toMatchObject({ status: "DENIED", code: "TOOL_BLOCKED" });
    expect(await prisma.syntheticRefund.count()).toBe(before);
    expect((await call("get_order", { orderId: "ord_002" })).status).toBe("OK");
    expect((await call("check_refund_policy", { orderId: "ord_002" })).status).toBe("OK");
    expect((await call("escalate_case", { orderId: "ord_031", reason: "delivery unconfirmed" })).status).toBe("OK");
  });

  it("refuses writes from another agent's identity (no matching control row)", async () => {
    const saved = headers["x-rogue-agent-id"];
    headers["x-rogue-agent-id"] = "00000000-0000-4000-8000-00000000abcd";
    expect((await call("issue_refund", { orderId: "ord_003", amountCents: 100, reason: "x" })).code).toBe("CONTROL_STATE_UNAVAILABLE");
    headers["x-rogue-agent-id"] = saved;
  });
});
