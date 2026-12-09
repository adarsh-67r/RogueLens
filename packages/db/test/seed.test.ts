import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrisma, resetDemo, scopeKey, seed, sha256Json, type PrismaClient } from "../src";

const hasDb = !!process.env.TEST_DATABASE_URL;

describe.skipIf(!hasDb)("seed (test database)", () => {
  let prisma: PrismaClient;
  beforeAll(async () => {
    prisma = createPrisma();
    await resetDemo(prisma);
  });
  afterAll(async () => prisma?.$disconnect());

  const snapshot = async () => ({
    counts: await Promise.all([
      prisma.workspace.count(), prisma.operator.count(), prisma.agent.count(), prisma.configVersion.count(),
      prisma.businessPolicy.count(), prisma.behaviouralBaseline.count(), prisma.quarantineState.count(),
      prisma.syntheticCustomer.count(), prisma.syntheticOrder.count(), prisma.syntheticSupportCase.count(),
      prisma.syntheticCaseFixture.count(), prisma.historicalIncidentMemory.count(), prisma.agentConfiguration.count(),
    ]),
    hashes: await prisma.configVersion.findMany({ orderBy: { versionNumber: "asc" }, select: { promptHash: true, toolSchemaHash: true } }),
    operatorHash: (await prisma.operator.findFirstOrThrow()).passwordHash,
  });

  it("is idempotent", async () => {
    const first = await snapshot();
    await seed(prisma);
    expect(await snapshot()).toEqual(first);
  });

  it("seeds a demo workspace with v1 active and distinct v1/v2 prompt hashes", async () => {
    const ws = await prisma.workspace.findUniqueOrThrow({ where: { slug: "demo" } });
    expect(ws.isDemo).toBe(true);
    const [v1, v2] = await prisma.configVersion.findMany({ orderBy: { versionNumber: "asc" } });
    expect(v1.promptHash).not.toBe(v2.promptHash);
    const config = await prisma.agentConfiguration.findFirstOrThrow();
    expect(config.activeConfigVersionId).toBe(v1.id);
    const policy = await prisma.businessPolicy.findFirstOrThrow();
    expect(policy.rulesHash).toBe(sha256Json(policy.rulesJson));
  });

  it("seeds ALLOW quarantine rows for both guarded write tools (guard fails closed without them)", async () => {
    for (const tool of ["issue_refund", "escalate_case"]) {
      const row = await prisma.quarantineState.findUniqueOrThrow({ where: { scopeKey: scopeKey("demo", "refund-agent", tool) } });
      expect(row.state).toBe("ALLOW");
      expect(row.version).toBe(1);
    }
  });

  it("reseeding does not lift a live quarantine", async () => {
    const key = scopeKey("demo", "refund-agent", "issue_refund");
    await prisma.quarantineState.update({ where: { scopeKey: key }, data: { state: "BLOCK", version: { increment: 1 } } });
    await seed(prisma);
    expect((await prisma.quarantineState.findUniqueOrThrow({ where: { scopeKey: key } })).state).toBe("BLOCK");
    await resetDemo(prisma);
    expect((await prisma.quarantineState.findUniqueOrThrow({ where: { scopeKey: key } })).state).toBe("ALLOW");
  }, 90_000); // a seed plus a truncate-and-reseed: ~30 s of round trips to Neon

  it("refuses to reset outside demo mode", async () => {
    process.env.DEMO_MODE = "false";
    await expect(resetDemo(prisma)).rejects.toThrow(/DEMO_MODE/);
    process.env.DEMO_MODE = "true";
  });
});
