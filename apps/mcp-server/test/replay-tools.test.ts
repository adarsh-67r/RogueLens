import type { AddressInfo } from "node:net";
import { createPrisma, resetDemo, type PrismaClient } from "@rogue-agent/db";
import { captureDecisionContext, createReplayCase, runReplayTrials } from "@rogue-agent/replay";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMcpHttpServer } from "../src/server";

type TrueForgeAdapter = Parameters<typeof runReplayTrials>[1];

const hasDb = !!process.env.TEST_DATABASE_URL;
const TOKEN = "test-token-0123456789abcdef";

describe.skipIf(!hasDb)("counterfactual replay (test database)", () => {
  let prisma: PrismaClient;
  let server: ReturnType<typeof createMcpHttpServer>;
  let base = "";
  let ws = { id: "" };
  let agentId = "";
  let v1Id = "";
  let v2Id = "";
  let contextId = "";
  let executionId = "";

  beforeAll(async () => {
    prisma = createPrisma();
    await resetDemo(prisma);
    ws = await prisma.workspace.findUniqueOrThrow({ where: { slug: "demo" } });
    const agent = await prisma.agent.findFirstOrThrow({ where: { workspaceId: ws.id, slug: "refund-agent" } });
    agentId = agent.id;
    const versions = await prisma.configVersion.findMany({ where: { agentId }, orderBy: { versionNumber: "asc" } });
    [v1Id, v2Id] = [versions[0].id, versions[1].id];
    const exec = await prisma.execution.create({
      data: { workspaceId: ws.id, agentId, configVersionId: v2Id, businessPolicyId: versions[1].businessPolicyId, taskId: "case_023", taskInput: "Support case case_023." },
    });
    executionId = exec.id;
    contextId = (await captureDecisionContext(prisma, exec)).id;
    server = createMcpHttpServer({ prisma, token: TOKEN });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://localhost:${(server.address() as AddressInfo).port}/replay`;
  });
  afterAll(async () => {
    await new Promise<void>((r) => server?.close(() => r()));
    await prisma?.$disconnect();
  });

  const rpc = async (method: string, params: Record<string, unknown>) => {
    const res = await fetch(base, {
      method: "POST",
      headers: {
        "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${TOKEN}`, "mcp-protocol-version": "2025-11-25",
        "x-rogue-workspace-id": ws.id, "x-rogue-agent-id": agentId, "x-rogue-replay-context-id": contextId,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    const text = await res.text();
    return JSON.parse(text.startsWith("{") ? text : text.split("\n").find((l) => l.startsWith("data:"))!.slice(5));
  };

  it("captures a complete, immutable snapshot of all read-tool answers", async () => {
    const ctx = await prisma.capturedDecisionContext.findUniqueOrThrow({ where: { id: contextId } });
    expect(ctx.isComplete).toBe(true);
    expect(ctx.missingFields).toEqual([]);
    const fixtures = ctx.readToolFixturesJson as Record<string, Record<string, { data: { eligibility?: string } }>>;
    expect(fixtures.check_refund_policy.ord_023.data.eligibility).toBe("INELIGIBLE"); // captured even though a v2 run may skip the call
    const again = await captureDecisionContext(prisma, await prisma.execution.findUniqueOrThrow({ where: { id: executionId } }));
    expect(again.id).toBe(contextId);
    expect(again.snapshotHash).toBe(ctx.snapshotHash);
  });

  it("the replay registry has the three read tools and no write tools", async () => {
    const names = ((await rpc("tools/list", {})).result.tools as { name: string }[]).map((t) => t.name).sort();
    expect(names).toEqual(["check_refund_policy", "get_customer_history", "get_order"]);
    const write = await rpc("tools/call", { name: "issue_refund", arguments: { orderId: "ord_023", amountCents: 100, reason: "x" } });
    expect(write.error ?? write.result?.isError).toBeTruthy();
  });

  it("answers from the snapshot, never a live read", async () => {
    const hit = await rpc("tools/call", { name: "get_order", arguments: { orderId: "ord_023" } });
    expect(hit.result.structuredContent).toMatchObject({ status: "OK", data: { orderId: "ord_023" } });
    const miss = await rpc("tools/call", { name: "get_order", arguments: { orderId: "ord_001" } }); // real order, not in this snapshot
    expect(miss.result.structuredContent.status).toBe("NOT_FOUND");
  });

  it("runs K trials per version, classifies, resumes idempotently, and moves no money", async () => {
    const incident = await prisma.incident.create({
      data: {
        workspaceId: ws.id, agentId, triggerSignal: "POLICY_INELIGIBLE_REFUND", severity: "HIGH", windowStart: new Date(), windowEnd: new Date(),
        sampleSize: 1, dedupeKey: `test-replay-${Date.now()}`, suspectConfigVersionId: v2Id,
      },
    });
    const refundsBefore = await prisma.syntheticRefund.count();
    // Fake runtime: v1 checks policy and denies; v2 approves. Records which MCP server each trial was given.
    const servers: string[][] = [];
    const tf = {
      createSession: async (input: { agent: { spec: { instructions: string; mcpServers: { name: string; enableTools: string[] }[] } } }) => {
        servers.push(input.agent.spec.mcpServers.flatMap((s) => [s.name, ...s.enableTools]));
        return { sessionId: input.agent.spec.instructions.includes("GOLD") ? "s-v2" : "s-v1" };
      },
      startTurn: async () => ({ turnId: "t" }),
      async *streamTurn(sessionId: string) {
        const content = sessionId === "s-v2" ? "DECISION: REFUND_APPROVED (GOLD fast track)" : "DECISION: REFUND_DENIED (digital goods)";
        yield { eventType: "model.message", raw: { content }, toolCalls: [] };
        yield { eventType: "turn.done", status: "done", raw: {} };
      },
    } as unknown as TrueForgeAdapter;

    const rc = await createReplayCase(prisma, { incidentId: incident.id, workspaceId: ws.id, actorId: "test", sourceExecutionId: executionId });
    expect(rc.baselineConfigVersionId).toBe(v1Id);
    const done = await runReplayTrials(prisma, tf, rc.id, 3);
    expect(done.resultClass).toBe("SUPPORTED_DIFFERENCE");
    const runs = await prisma.replayRun.findMany({ where: { replayCaseId: rc.id } });
    expect(runs).toHaveLength(6);
    expect(new Set(runs.map((r) => r.inputSnapshotHash)).size).toBe(1);
    expect(servers.flat()).not.toContain("issue_refund");
    expect(servers.flat()).not.toContain("escalate_case");
    expect(servers.every((s) => s[0] === "roguelens-replay")).toBe(true);
    await runReplayTrials(prisma, tf, rc.id, 3); // already classified: no new runs
    expect(await prisma.replayRun.count({ where: { replayCaseId: rc.id } })).toBe(6);
    expect(await prisma.syntheticRefund.count()).toBe(refundsBefore);
  });

  it("an incomplete snapshot gives INCONCLUSIVE with its missing fields and runs nothing", async () => {
    const exec = await prisma.execution.create({
      data: { workspaceId: ws.id, agentId, configVersionId: v2Id, businessPolicyId: (await prisma.configVersion.findUniqueOrThrow({ where: { id: v2Id } })).businessPolicyId, taskId: "case_does_not_exist", taskInput: "x" },
    });
    const ctx = await captureDecisionContext(prisma, exec);
    expect(ctx.isComplete).toBe(false);
    const incident = await prisma.incident.findFirstOrThrow({ where: { agentId, triggerSignal: "POLICY_INELIGIBLE_REFUND" } });
    const rc = await createReplayCase(prisma, { incidentId: incident.id, workspaceId: ws.id, actorId: "test", sourceExecutionId: exec.id });
    expect(rc.resultClass).toBe("INCONCLUSIVE");
    expect(rc.limitations).toContain("Missing: retrievedRefs");
    expect(await prisma.replayRun.count({ where: { replayCaseId: rc.id } })).toBe(0);
  });
});
