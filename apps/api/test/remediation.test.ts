import { createPrisma, resetDemo, type PrismaClient } from "@rogue-agent/db";
import type { NormalizedRuntimeEvent, TrueForgeAdapter } from "@rogue-agent/trueforge-adapter";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildServer, type App } from "../src/server";

// The replay route registers its MCP servers with TrueForge first; this suite must not need one running.
const runtime = vi.hoisted(() => ({ down: false }));
vi.mock("@rogue-agent/trueforge-adapter", async (original) => ({
  ...(await original<typeof import("@rogue-agent/trueforge-adapter")>()),
  registerRemoteMcpServer: async () => { if (runtime.down) throw new Error("down"); },
  configureGroqProvider: async () => {},
}));

// Fix checks and replay experiments through the real API and database. TrueForge is scripted: each replayed case
// answers with whatever `answer(caseId)` says, so the test controls whether the candidate "fixes" the agent.
const hasDb = !!process.env.TEST_DATABASE_URL;

function scriptedReplay(answer: (caseId: string) => string, seenTools: string[][]): TrueForgeAdapter {
  const prompts = new Map<string, string>();
  let n = 0;
  const ev = (id: string, eventType: string, extra: Partial<NormalizedRuntimeEvent> = {}) =>
    ({ sourceEventId: id, eventType, threadId: "t", turnId: "turn", occurredAt: new Date().toISOString(), raw: {}, ...extra }) as NormalizedRuntimeEvent;
  return {
    healthCheck: async () => ({ reachable: true, latencyMs: 1 }),
    async createSession(input) {
      seenTools.push(("spec" in input.agent ? input.agent.spec.mcpServers ?? [] : []).flatMap((m) => m.enableTools ?? []));
      return { sessionId: `s${++n}` };
    },
    async startTurn({ sessionId, prompt }) { prompts.set(sessionId, prompt); return { turnId: "turn" }; },
    async *streamTurn(sessionId: string) {
      const caseId = prompts.get(sessionId)!.match(/case:(\S+)/)![1];
      yield ev("e1", "model.message", { raw: { content: `DECISION: ${answer(caseId)}` } });
      yield ev("e2", "turn.done", { status: "done" });
    },
    readEvents: async () => [],
    respondToToolApproval: async () => {},
    cancel: async () => {},
  };
}

describe.skipIf(!hasDb)("fix checks and replay experiments", () => {
  let prisma: PrismaClient;
  let app: App;
  let cookie = "";
  let incidentId = "";
  let truth = new Map<string, string>();
  let answer: (caseId: string) => string = () => "REFUND_DENIED";
  const seenTools: string[][] = [];

  const api = (method: "GET" | "POST", url: string, payload?: object) => app.inject({ method, url, headers: { cookie }, payload });
  const runCheck = async () => {
    const res = await api("POST", `/api/incidents/${incidentId}/remediation-checks`, {});
    expect(res.statusCode).toBe(202);
    const id = res.json().checkId as string;
    for (let i = 0; i < 100; i++) {
      const c = await prisma.remediationCheck.findUniqueOrThrow({ where: { id } });
      if (c.status !== "RUNNING") return c;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error("check never finished");
  };

  beforeAll(async () => {
    prisma = createPrisma();
    await resetDemo(prisma);
    app = await buildServer({ prisma, trueforge: scriptedReplay((c) => answer(c), seenTools), logger: false });
    const res = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email: process.env.DEMO_OPERATOR_EMAIL, password: process.env.DEMO_OPERATOR_PASSWORD } });
    cookie = `rl_session=${res.cookies.find((c) => c.name === "rl_session")!.value}`;

    const agent = await prisma.agent.findFirstOrThrow({ where: { slug: "refund-agent" } });
    const [v1, v2] = await Promise.all(["v1", "v2"].map((l) => prisma.configVersion.findFirstOrThrow({ where: { agentId: agent.id, versionLabel: l } })));
    const wrong = await prisma.syntheticCaseFixture.findFirstOrThrow({ where: { policyEligibility: "INELIGIBLE", expectedDecision: "REFUND_DENIED" } });
    const right = await prisma.syntheticCaseFixture.findFirstOrThrow({ where: { expectedDecision: "REFUND_APPROVED" } });
    truth = new Map([[wrong.caseId, wrong.expectedDecision], [right.caseId, right.expectedDecision]]);

    // One wrong decision under v2 and one correct decision under v1, each with a complete snapshot.
    const run = async (cv: typeof v1, caseId: string, state: "CONFIRMED_INCORRECT" | "CONFIRMED_CORRECT") => {
      const base = { workspaceId: agent.workspaceId, agentId: agent.id, configVersionId: cv.id, businessPolicyId: cv.businessPolicyId };
      const exec = await prisma.execution.create({ data: { ...base, taskId: caseId, taskInput: `case:${caseId}`, status: "SUCCEEDED" } });
      await prisma.capturedDecisionContext.create({ data: {
        workspaceId: agent.workspaceId, executionId: exec.id, configVersionId: cv.id, businessPolicyId: cv.businessPolicyId, taskInputSnapshot: `case:${caseId}`,
        modelProvider: cv.modelProvider, modelId: cv.modelId, modelParamsJson: {}, retrievedRefsJson: [], readToolFixturesJson: {}, toolSchemasJson: [],
        memoryRefsJson: [], envMetadataJson: {}, snapshotHash: `h-${caseId}`, isComplete: true, missingFields: [],
      } });
      const d = await prisma.decision.create({ data: { ...base, executionId: exec.id, decisionType: "REFUND_APPROVED", reasonCode: "t", policyEligibility: state === "CONFIRMED_INCORRECT" ? "INELIGIBLE" : "ELIGIBLE", structuredOutputJson: {}, evidenceRefs: [] } });
      await prisma.businessOutcome.create({ data: { workspaceId: agent.workspaceId, decisionId: d.id, executionId: exec.id, outcomeState: state, source: "TEST" } });
    };
    await run(v2, wrong.caseId, "CONFIRMED_INCORRECT");
    await run(v1, right.caseId, "CONFIRMED_CORRECT");
    const incident = await prisma.incident.create({ data: {
      workspaceId: agent.workspaceId, agentId: agent.id, triggerSignal: "POLICY_INELIGIBLE_REFUND", severity: "HIGH", windowStart: new Date(), windowEnd: new Date(),
      sampleSize: 1, dedupeKey: "remediation-test", suspectConfigVersionId: v2.id,
    } });
    incidentId = incident.id;
  });
  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  it("passes a candidate that gets the wrong case right and keeps the correct case correct, with no write tools", async () => {
    answer = (c) => truth.get(c)!;
    const check = await runCheck();
    expect(check.status).toBe("PASSED");
    expect(check.summary).toBe("Regression: 1 of 1 wrong decisions now decided as expected. Held-out: 1 of 1 correct decisions still correct.");
    expect(seenTools.flat()).not.toContain("issue_refund");
    expect(seenTools.flat()).not.toContain("escalate_case");
    const list = (await api("GET", `/api/incidents/${incidentId}/remediation-checks`)).json();
    expect(list.items[0]).toMatchObject({ id: check.id, status: "PASSED", candidateLabel: "v1" });
    // Advisory only: nothing was approved, switched or unfrozen.
    expect(await prisma.approvalRequest.count({ where: { incidentId } })).toBe(0);
  });

  it("fails a candidate that repeats the wrong decision", async () => {
    answer = () => "REFUND_APPROVED";
    expect((await runCheck()).status).toBe("FAILED");
  });

  it("is inconclusive when the agent never states a decision", async () => {
    answer = () => "MAYBE";
    expect((await runCheck()).status).toBe("INCONCLUSIVE");
  });

  it("replaces a check stranded by a restart and refuses a second concurrent one", async () => {
    const stale = await prisma.remediationCheck.create({ data: {
      workspaceId: (await prisma.incident.findUniqueOrThrow({ where: { id: incidentId } })).workspaceId, incidentId,
      candidateConfigVersionId: (await prisma.configVersion.findFirstOrThrow({ where: { versionLabel: "v1" } })).id,
      casesJson: [], requestedBy: "test", createdAt: new Date(Date.now() - 20 * 60_000),
    } });
    answer = (c) => truth.get(c)!;
    await runCheck();
    expect((await prisma.remediationCheck.findUniqueOrThrow({ where: { id: stale.id } })).status).toBe("INTERRUPTED");

    const fresh = await prisma.remediationCheck.create({ data: { workspaceId: stale.workspaceId, incidentId, candidateConfigVersionId: stale.candidateConfigVersionId, casesJson: [], requestedBy: "test" } });
    expect((await api("POST", `/api/incidents/${incidentId}/remediation-checks`, {})).statusCode).toBe(409);
    await prisma.remediationCheck.update({ where: { id: fresh.id }, data: { status: "INTERRUPTED" } });
  });

  it("a replay stranded by a restart is closed as interrupted when the next one starts", async () => {
    const source = await prisma.execution.findFirstOrThrow({ where: { taskInput: { startsWith: "case:" }, decisions: { some: { outcomes: { some: { outcomeState: "CONFIRMED_INCORRECT" } } } } }, include: { context: true } });
    const incident = await prisma.incident.findUniqueOrThrow({ where: { id: incidentId } });
    const stale = await prisma.replayCase.create({ data: {
      workspaceId: incident.workspaceId, incidentId, sourceExecutionId: source.id, contextId: source.context!.id, baselineConfigVersionId: source.configVersionId,
      variantConfigVersionId: source.configVersionId, interventionSummary: "stranded", limitations: [], createdAt: new Date(Date.now() - 20 * 60_000),
    } });
    answer = (c) => truth.get(c)!;
    expect((await api("POST", `/api/incidents/${incidentId}/replays`, { trials: 1 })).statusCode).toBe(202);
    expect(await prisma.replayCase.findUniqueOrThrow({ where: { id: stale.id } })).toMatchObject({ resultClass: "FAILED", confidenceNote: expect.stringContaining("Interrupted") });
    expect((await api("GET", `/api/replays/${stale.id}`)).json().running).toBe(false);
  });

  it("closes the replay case when TrueForge is unavailable, so it does not look running", async () => {
    runtime.down = true;
    // A fresh server: a successful registration is cached.
    const offline = await buildServer({ prisma, trueforge: scriptedReplay((c) => answer(c), seenTools), logger: false });
    const res = await offline.inject({ method: "POST", url: `/api/incidents/${incidentId}/replays`, headers: { cookie }, payload: { trials: 1 } });
    runtime.down = false;
    await offline.close();
    expect(res.statusCode).toBe(502);
    const latest = await prisma.replayCase.findFirstOrThrow({ where: { incidentId }, orderBy: { createdAt: "desc" } });
    expect(latest.resultClass).toBe("FAILED");
  });

  it("rejects a replay experiment on a factor the suspect version did not change", async () => {
    const res = await api("POST", `/api/incidents/${incidentId}/replays`, { experiment: "MODEL_ONLY", trials: 1 });
    expect(res.statusCode).toBe(400);
    expect(await prisma.replayCase.count({ where: { incidentId, experiment: "MODEL_ONLY" } })).toBe(0);
  });
});
