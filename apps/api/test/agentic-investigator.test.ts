import { createPrisma, resetDemo, resolveEvidence, type PrismaClient } from "@rogue-agent/db";
import type { NormalizedRuntimeEvent, TrueForgeAdapter } from "@rogue-agent/trueforge-adapter";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resumeAfterDecision, startInvestigation } from "../src/services/investigator";

// The investigator looks things up itself; what it found must survive the approval pause and be citeable.
const hasDb = !!process.env.TEST_DATABASE_URL;

const ev = (id: string, eventType: string, extra: Record<string, unknown> = {}) =>
  ({ sourceEventId: id, eventType, threadId: "t", turnId: "turn", occurredAt: new Date().toISOString(), raw: {}, ...extra }) as NormalizedRuntimeEvent;
const toolCall = (id: string, name: string, args: object) =>
  ev(`m-${id}`, "model.message", { toolCalls: [{ id, name, arguments: JSON.stringify(args), serverName: "x" }] });

describe.skipIf(!hasDb)("agentic investigator", () => {
  let prisma: PrismaClient;
  let incident: { id: string; workspaceId: string; agentId: string };
  let configRef = "";
  const sessions: { mcpServers?: { name: string; enableTools?: string[]; requireApprovalForTools?: string[] }[] }[] = [];

  const tf = (): TrueForgeAdapter => ({
    healthCheck: async () => ({ reachable: true, latencyMs: 1 }),
    async createSession(input) { if ("spec" in input.agent) sessions.push(input.agent.spec); return { sessionId: "s1" }; },
    async startTurn() { return { turnId: "turn" }; },
    async *streamTurn(_s: string, _t: string, after?: string) {
      if (!after) {
        yield toolCall("c1", "get_prompt_versions", { limit: 2 });
        yield ev("r1", "tool.response", { toolCallId: "c1", raw: { content: JSON.stringify({ status: "OK", data: { versions: [{}, {}] }, evidenceRefs: [configRef] }) } });
        yield toolCall("c2", "quarantine_tool", { toolName: "issue_refund", reason: "skips the policy check" });
        yield ev("a1", "tool.approval_required", { approvalToolCallIds: ["c2"] });
        return;
      }
      yield ev("f1", "model.message", { raw: { content: JSON.stringify({
        status: "COMPLETE", summary: "v2 skips the policy check.", hypotheses: [], missingEvidence: [],
        facts: [{ statement: "v2 added the shortcut line.", evidenceRefs: [configRef] }, { statement: "Invented.", evidenceRefs: ["decision:never-seen"] }],
      }) } });
      yield ev("f2", "turn.done", { status: "done" });
    },
    readEvents: async () => [],
    respondToToolApproval: async () => {},
    cancel: async () => {},
  });

  const until = async <T>(fn: () => Promise<T | null | undefined | false>) => {
    for (let i = 0; i < 150; i++) {
      const v = await fn();
      if (v) return v;
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error("timed out");
  };

  beforeAll(async () => {
    prisma = createPrisma();
    await resetDemo(prisma);
    const agent = await prisma.agent.findFirstOrThrow({ where: { slug: "refund-agent" } });
    const v2 = await prisma.configVersion.findFirstOrThrow({ where: { agentId: agent.id, versionLabel: "v2" } });
    configRef = `config_version:${v2.id}`;
    incident = await prisma.incident.create({ data: {
      workspaceId: agent.workspaceId, agentId: agent.id, triggerSignal: "POLICY_INELIGIBLE_REFUND", severity: "HIGH",
      windowStart: new Date(), windowEnd: new Date(), sampleSize: 1, dedupeKey: "agentic-test", suspectConfigVersionId: v2.id,
    } });
  });
  afterAll(async () => { await prisma?.$disconnect(); });

  it("gets read-only evidence tools, records each lookup, and may cite what it found after the approval pause", async () => {
    const adapter = tf();
    const inv = await startInvestigation(prisma, adapter, incident.id, "test");
    const approval = await until(() => prisma.approvalRequest.findFirst({ where: { incidentId: incident.id, status: "PENDING" } }));

    const servers = sessions[0].mcpServers!;
    expect(servers.find((s) => s.name === "roguelens-evidence")).toMatchObject({ requireApprovalForTools: [], enableTools: expect.arrayContaining(["get_prompt_versions", "get_execution_trace"]) });
    expect(servers.find((s) => s.name === "roguelens-control")).toMatchObject({ requireApprovalForTools: ["quarantine_tool"] });
    const paused = await prisma.investigation.findUniqueOrThrow({ where: { id: inv.id } });
    expect(paused.toolTraceJson).toMatchObject([{ name: "get_prompt_versions", status: "OK", refs: [configRef] }]);

    await resumeAfterDecision(prisma, adapter, (approval.payloadJson as { runtime: Parameters<typeof resumeAfterDecision>[2] }).runtime, true, "ok");
    const done = await until(async () => {
      const i = await prisma.investigation.findUniqueOrThrow({ where: { id: inv.id } });
      return i.reportJson ? i : null;
    });
    const report = done.reportJson as { origin: string; facts: { statement: string }[]; limitations: string[] };
    expect(report.origin).toBe("MODEL");
    expect(report.facts.map((f) => f.statement)).toEqual(["v2 added the shortcut line."]);
    expect(report.limitations.join(" ")).toContain("Invented.");
  });

  it("can resolve every kind of ref the evidence tools hand out", async () => {
    const cv = await prisma.configVersion.findFirstOrThrow({ where: { agentId: incident.agentId } });
    const exec = await prisma.execution.create({ data: { workspaceId: incident.workspaceId, agentId: incident.agentId, configVersionId: cv.id, businessPolicyId: cv.businessPolicyId, taskId: "case_001", taskInput: "x" } });
    const common = { workspaceId: incident.workspaceId, executionId: exec.id, agentId: incident.agentId };
    const event = await prisma.executionEvent.create({ data: { ...common, configVersionId: cv.id, source: "TRUEFORGE", sourceEventId: "agentic-1", eventType: "turn.created", sequence: 0, payloadHash: "h", redactedPayloadJson: {}, occurredAt: new Date() } });
    const call = await prisma.toolCall.create({ data: { ...common, toolName: "get_order", toolSchemaVersion: "v1", accessClass: "READ", correlationId: "c", redactedInputJson: {}, calledAt: new Date() } });
    const memory = await prisma.historicalIncidentMemory.findFirstOrThrow({ where: { workspaceId: incident.workspaceId } });
    for (const ref of [`event:${event.id}`, `tool_call:${call.id}`, `memory:${memory.id}`]) {
      expect(await resolveEvidence(prisma, incident.workspaceId, ref), ref).not.toBeNull();
    }
  });
});
