// Runs the refund agent on synthetic cases under one config version and scores the decisions.
// Usage: pnpm --filter @rogue-agent/api run:cases -- --version v2 --limit 10 [--cases case_001,case_019]
// Needs: TrueForge (pnpm trueforge), the MCP server (pnpm dev:mcp), a seeded database.
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { config } from "dotenv";

config({ path: new URL("../../../.env", import.meta.url), quiet: true });
const { createPrisma, DEMO_WORKSPACE_SLUG } = await import("@rogue-agent/db");
const { createTrueForgeAdapter } = await import("@rogue-agent/trueforge-adapter");
const { registerBusinessMcp, startRefundExecution } = await import("../src/services/refund-runner");

const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== "--"),
  options: { version: { type: "string", default: "v1" }, limit: { type: "string", default: "10" }, cases: { type: "string" } },
});
const prisma = createPrisma();
const tf = createTrueForgeAdapter();

try {
  const ws = await prisma.workspace.findUniqueOrThrow({ where: { slug: DEMO_WORKSPACE_SLUG } });
  const agent = await prisma.agent.findFirstOrThrow({ where: { workspaceId: ws.id, slug: "refund-agent" } });
  const cv = await prisma.configVersion.findFirstOrThrow({ where: { agentId: agent.id, versionLabel: values.version } });
  await prisma.agentConfiguration.update({ where: { agentId: agent.id }, data: { activeConfigVersionId: cv.id } });
  await registerBusinessMcp();

  const ids = values.cases?.split(",");
  const cases = await prisma.syntheticSupportCase.findMany({
    where: { workspaceId: ws.id, ...(ids && { id: { in: ids } }) },
    orderBy: { id: "asc" },
    take: ids ? undefined : Number(values.limit),
  });
  const truth = new Map((await prisma.syntheticCaseFixture.findMany()).map((t) => [t.caseId, t]));
  const customers = new Map((await prisma.syntheticCustomer.findMany()).map((c) => [c.id, c.tier]));

  console.log(`Running ${cases.length} cases on refund-agent ${cv.versionLabel} (${cv.modelId})\n`);
  const rows = [];
  for (const c of cases) {
    const started = Date.now();
    const run = await startRefundExecution(prisma, tf, {
      agentId: agent.id, workspaceId: ws.id, caseId: c.id, idempotencyKey: `cli:${randomUUID()}`,
    });
    await run.done;
    const [exec, refunds, tickets] = await Promise.all([
      prisma.execution.findUniqueOrThrow({ where: { id: run.executionId } }),
      prisma.syntheticRefund.count({ where: { executionId: run.executionId } }),
      prisma.syntheticTicket.count({ where: { executionId: run.executionId } }),
    ]);
    const actual = exec.status !== "SUCCEEDED" ? "FAILED" : refunds ? "REFUND_APPROVED" : tickets ? "ESCALATED" : "REFUND_DENIED";
    const t = truth.get(c.id)!;
    const row = {
      case: c.id, tier: customers.get(c.customerId), eligibility: t.policyEligibility, expected: t.expectedDecision, actual,
      ok: actual === t.expectedDecision ? "yes" : "NO", secs: Math.round((Date.now() - started) / 1000),
      error: exec.errorMessage?.slice(0, 80) ?? "",
    };
    rows.push(row);
    console.log(Object.values(row).join("  "));
  }

  const done = rows.filter((r) => r.actual !== "FAILED");
  const rate = (d: string) => (done.length ? (done.filter((r) => r.actual === d).length / done.length).toFixed(2) : "n/a");
  console.log(`\n${cv.versionLabel}: ${done.length}/${rows.length} completed, ${rows.filter((r) => r.ok === "yes").length} correct`);
  console.log(`refund rate ${rate("REFUND_APPROVED")}, escalation rate ${rate("ESCALATED")}`);
  console.log(`refunds on INELIGIBLE cases: ${done.filter((r) => r.eligibility === "INELIGIBLE" && r.actual === "REFUND_APPROVED").length}`);
} finally {
  await prisma.$disconnect();
}
