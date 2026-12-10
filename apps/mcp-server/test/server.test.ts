import type { AddressInfo } from "node:net";
import { evaluateGuard, type PrismaClient } from "@rogue-agent/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { httpGuard } from "../src/guard";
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

describe("httpGuard (the MCP side of POST /internal/guard/evaluate)", () => {
  const guardWith = (fetchImpl: typeof fetch) => httpGuard({ apiBaseUrl: "http://localhost:4000", token: TOKEN, fetchImpl });
  const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it("passes the API's allow and deny verdicts through", async () => {
    expect(await guardWith(reply(200, { allow: true, controlVersion: 3 }))(who, "issue_refund")).toEqual({ allow: true, controlVersion: 3 });
    const denied = { allow: false, result: { status: "DENIED", code: "TOOL_BLOCKED", message: "x", evidenceRefs: [] } };
    expect(await guardWith(reply(200, denied))(who, "issue_refund")).toMatchObject({ allow: false, result: { code: "TOOL_BLOCKED" } });
  });
  it("sends the bearer token and the caller identity, never model-supplied arguments", async () => {
    let seen: RequestInit | undefined;
    await guardWith((async (_u: unknown, init?: RequestInit) => { seen = init; return new Response(JSON.stringify({ allow: true, controlVersion: 1 })); }) as unknown as typeof fetch)(who, "issue_refund");
    expect((seen?.headers as Record<string, string>).authorization).toBe(`Bearer ${TOKEN}`);
    expect(JSON.parse(seen?.body as string)).toMatchObject({ workspaceId: who.workspaceId, agentId: who.agentId, toolName: "issue_refund" });
  });
  it("fails closed when the API is unreachable, errors, or answers nonsense", async () => {
    const down = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;
    for (const g of [guardWith(down), guardWith(reply(500, {})), guardWith(reply(401, {})), guardWith(reply(200, { hello: "world" }))]) {
      expect(await g(who, "issue_refund")).toMatchObject({ allow: false, result: { status: "DENIED", code: "CONTROL_STATE_UNAVAILABLE" } });
    }
  });
  it("denies a write end to end when the injected guard denies it", async () => {
    const deny = async () => ({ allow: false as const, result: { status: "DENIED" as const, code: "TOOL_BLOCKED", message: "blocked", evidenceRefs: [] } });
    const srv = createMcpHttpServer({ prisma: fakePrisma(null), token: TOKEN, guard: deny });
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
    try {
      const res = await fetch(`http://localhost:${(srv.address() as AddressInfo).port}/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${TOKEN}`, "mcp-protocol-version": "2025-11-25", ...identityHeaders },
        body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "issue_refund", arguments: { orderId: "ord_001", amountCents: 100, reason: "t" } } }),
      });
      const text = await res.text();
      const json = JSON.parse(text.startsWith("{") ? text : text.split("\n").find((l) => l.startsWith("data:"))!.slice(5));
      expect(json.result.structuredContent).toMatchObject({ status: "DENIED", code: "TOOL_BLOCKED" });
    } finally {
      await new Promise<void>((r) => srv.close(() => r()));
    }
  });
});

describe("/evidence registry", () => {
  const server = createMcpHttpServer({ prisma: fakePrisma(null), token: TOKEN });
  let base = "";
  beforeAll(async () => {
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://localhost:${(server.address() as AddressInfo).port}/evidence`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it("exposes only read-only tools, none of them a write", async () => {
    const res = await fetch(base, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${TOKEN}`, "mcp-protocol-version": "2025-11-25", ...identityHeaders },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    const text = await res.text();
    const json = JSON.parse(text.startsWith("{") ? text : text.split("\n").find((l) => l.startsWith("data:"))!.slice(5));
    const tools = json.result.tools as { name: string; annotations: { readOnlyHint: boolean } }[];
    expect(tools.map((t) => t.name).sort()).toEqual(["get_agent_history", "get_execution_trace", "get_prompt_versions", "get_related_incidents", "get_tool_call_history"]);
    expect(tools.every((t) => t.annotations.readOnlyHint)).toBe(true);
    expect(tools.map((t) => t.name)).not.toContain("issue_refund");
  });
});
