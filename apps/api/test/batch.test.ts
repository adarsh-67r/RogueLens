import { createPrisma, resetDemo, type PrismaClient } from "@rogue-agent/db";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildServer, type App } from "../src/server";

// The batch picker only: the runtime is stubbed so no TrueForge or model is needed.
vi.mock("../src/services/refund-runner", async (original) => ({
  ...(await original<typeof import("../src/services/refund-runner")>()),
  registerBusinessMcp: async () => {},
  startRefundExecution: async () => ({ executionId: "x", status: "RUNNING", done: Promise.resolve() }),
}));
vi.mock("../src/services/investigator", async (original) => ({
  ...(await original<typeof import("../src/services/investigator")>()),
  registerInvestigatorRuntime: async () => {},
}));

describe.skipIf(!process.env.TEST_DATABASE_URL)("batch case picking", () => {
  let prisma: PrismaClient;
  let app: App;
  let cookie = "";
  beforeAll(async () => {
    prisma = createPrisma();
    await resetDemo(prisma);
    app = await buildServer({ prisma, logger: false });
    const res = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email: process.env.DEMO_OPERATOR_EMAIL, password: process.env.DEMO_OPERATOR_PASSWORD } });
    cookie = `rl_session=${res.cookies.find((c) => c.name === "rl_session")!.value}`;
  });
  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  it("retries a case whose run failed, and skips one that succeeded", async () => {
    const agent = await prisma.agent.findFirstOrThrow({ where: { slug: "refund-agent" }, include: { configuration: { include: { activeConfigVersion: true } } } });
    const cv = agent.configuration!.activeConfigVersion;
    const batch = async () => {
      const res = await app.inject({ method: "POST", url: `/api/agents/${agent.id}/batch`, headers: { cookie }, payload: { count: 3 } });
      expect(res.statusCode).toBe(202);
      return res.json().cases as string[];
    };
    const [first, second] = await batch();
    const record = (taskId: string, status: "SUCCEEDED" | "FAILED") =>
      prisma.execution.create({ data: { workspaceId: agent.workspaceId, agentId: agent.id, configVersionId: cv.id, businessPolicyId: cv.businessPolicyId, taskId, taskInput: "x", status } });
    await record(first, "FAILED");
    await record(second, "SUCCEEDED");
    await new Promise((r) => setTimeout(r, 200)); // let the first stubbed batch finish
    const next = await batch();
    expect(next).toContain(first);
    expect(next).not.toContain(second);
  });
});
