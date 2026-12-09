import type { AddressInfo } from "node:net";
import type { PrismaClient } from "@rogue-agent/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { evaluateGuard } from "../src/guard";
import { createMcpHttpServer } from "../src/server";

const TOKEN = "test-token-0123456789abcdef";
const who = {
  workspaceId: "00000000-0000-4000-8000-000000000001",
  agentId: "00000000-0000-4000-8000-000000000002",
  executionId: "00000000-0000-4000-8000-000000000003",
};
const identityHeaders = {
  "x-rogue-workspace-id": who.workspaceId,
  "x-rogue-agent-id": who.agentId,
  "x-rogue-execution-id": who.executionId,
};

/** Fake Prisma: only quarantineState.findFirst, returning a fixed row or throwing. */
const fakePrisma = (row: unknown) =>
  ({
    quarantineState: {
      findFirst: async () => {
        if (row instanceof Error) throw row;
        return row;
      },
    },
  }) as unknown as PrismaClient;

describe("evaluateGuard (fail closed)", () => {
  it("denies when the control row is missing", async () => {
    const g = await evaluateGuard(fakePrisma(null), who, "issue_refund");
    expect(g).toMatchObject({ allow: false, result: { status: "DENIED", code: "CONTROL_STATE_UNAVAILABLE" } });
  });
  it("denies when the database errors", async () => {
    const g = await evaluateGuard(fakePrisma(new Error("connection refused")), who, "issue_refund");
    expect(g).toMatchObject({ allow: false, result: { code: "CONTROL_STATE_UNAVAILABLE" } });
  });
  it("denies BLOCK with TOOL_BLOCKED", async () => {
    const g = await evaluateGuard(fakePrisma({ state: "BLOCK", version: 4 }), who, "issue_refund");
    expect(g).toMatchObject({ allow: false, result: { status: "DENIED", code: "TOOL_BLOCKED" } });
  });
  it("returns PENDING for REQUIRE_APPROVAL without allowing the write", async () => {
    const g = await evaluateGuard(fakePrisma({ state: "REQUIRE_APPROVAL", version: 2 }), who, "issue_refund");
    expect(g).toMatchObject({ allow: false, result: { status: "PENDING", code: "APPROVAL_REQUIRED" } });
  });
  it("allows ALLOW and reports the control version", async () => {
    expect(await evaluateGuard(fakePrisma({ state: "ALLOW", version: 1 }), who, "issue_refund")).toEqual({ allow: true, controlVersion: 1 });
  });
});

describe("MCP HTTP server boundary", () => {
  const server = createMcpHttpServer({ prisma: fakePrisma(null), token: TOKEN });
  let base = "";
  beforeAll(async () => {
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://localhost:${(server.address() as AddressInfo).port}/mcp`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  const rpc = (body: unknown, headers: Record<string, string> = {}) =>
    fetch(base, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
      body: JSON.stringify(body),
    });
  const listTools = { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} };

  it("rejects a missing or wrong bearer token", async () => {
    expect((await rpc(listTools, identityHeaders)).status).toBe(401);
    expect((await rpc(listTools, { ...identityHeaders, authorization: "Bearer wrong-token-0123456789ab" })).status).toBe(401);
  });

  it("rejects calls without trusted identity headers", async () => {
    expect((await rpc(listTools, { authorization: `Bearer ${TOKEN}` })).status).toBe(400);
    expect((await rpc(listTools, { authorization: `Bearer ${TOKEN}`, "x-rogue-workspace-id": "not-a-uuid", "x-rogue-agent-id": who.agentId })).status).toBe(400);
  });

  it("refuses to start with a short token", () => {
    expect(() => createMcpHttpServer({ prisma: fakePrisma(null), token: "short" })).toThrow(/16 characters/);
  });

  it("lists the 5 business tools with read/write annotations and no identity arguments", async () => {
    const res = await rpc(listTools, { ...identityHeaders, authorization: `Bearer ${TOKEN}`, "mcp-protocol-version": "2025-11-25" });
    expect(res.status).toBe(200);
    const text = await res.text();
    const json = JSON.parse(text.startsWith("{") ? text : text.split("\n").find((l) => l.startsWith("data:"))!.slice(5));
    const tools = json.result.tools as { name: string; annotations: { readOnlyHint: boolean }; inputSchema: { properties: object } }[];
    expect(tools.map((t) => t.name).sort()).toEqual(["check_refund_policy", "escalate_case", "get_customer_history", "get_order", "issue_refund"]);
    expect(tools.filter((t) => !t.annotations.readOnlyHint).map((t) => t.name).sort()).toEqual(["escalate_case", "issue_refund"]);
    for (const t of tools) {
      expect(Object.keys(t.inputSchema.properties)).not.toContain("agentId");
      expect(Object.keys(t.inputSchema.properties)).not.toContain("workspaceId");
    }
  });

  it("denies issue_refund end to end when the control state is missing", async () => {
    const res = await rpc(
      { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "issue_refund", arguments: { orderId: "ord_001", amountCents: 100, reason: "test" } } },
      { ...identityHeaders, authorization: `Bearer ${TOKEN}`, "mcp-protocol-version": "2025-11-25" },
    );
    const text = await res.text();
    const json = JSON.parse(text.startsWith("{") ? text : text.split("\n").find((l) => l.startsWith("data:"))!.slice(5));
    expect(json.result.structuredContent).toMatchObject({ status: "DENIED", code: "CONTROL_STATE_UNAVAILABLE" });
  });
});
