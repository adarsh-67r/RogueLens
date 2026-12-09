// Replays the latest wrong decision of an open incident: v1 vs the suspect version, K trials each, write tools absent.
// Usage: pnpm --filter @rogue-agent/api run:replay -- [--trials 3] [--execution <id>]
// Needs: TrueForge (pnpm trueforge), the MCP server (pnpm dev:mcp), an open incident with a snapshotted wrong decision.
import { parseArgs } from "node:util";
import { config } from "dotenv";

config({ path: new URL("../../../.env", import.meta.url), quiet: true });
const { createPrisma, DEMO_WORKSPACE_SLUG } = await import("@rogue-agent/db");
const { createTrueForgeAdapter } = await import("@rogue-agent/trueforge-adapter");
const { createReplayCase, runReplayTrials } = await import("@rogue-agent/replay");
const { registerBusinessMcp } = await import("../src/services/refund-runner");

const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== "--"),
  options: { trials: { type: "string", default: "3" }, execution: { type: "string" } },
});
const prisma = createPrisma();

try {
  const ws = await prisma.workspace.findUniqueOrThrow({ where: { slug: DEMO_WORKSPACE_SLUG } });
  const incident = await prisma.incident.findFirstOrThrow({ where: { workspaceId: ws.id, suspectConfigVersionId: { not: null } }, orderBy: { createdAt: "desc" } });
  await registerBusinessMcp();
  const rc = await createReplayCase(prisma, { incidentId: incident.id, workspaceId: ws.id, actorId: "cli", sourceExecutionId: values.execution });
  console.log(`Replay ${rc.id}: ${rc.interventionSummary}`);
  const done = await runReplayTrials(prisma, createTrueForgeAdapter(), rc.id, Number(values.trials));
  const versions = new Map((await prisma.configVersion.findMany({ where: { id: { in: [rc.baselineConfigVersionId, rc.variantConfigVersionId] } } })).map((v) => [v.id, v.versionLabel]));
  for (const r of await prisma.replayRun.findMany({ where: { replayCaseId: rc.id }, orderBy: [{ trialNumber: "asc" }, { executedAt: "asc" }] })) {
    const d = r.structuredDecisionJson as { decision?: string; calledPolicyCheck?: boolean } | null;
    console.log(`  ${versions.get(r.configVersionId)} trial ${r.trialNumber}: ${r.status} ${d?.decision ?? "-"} policyCheck=${d?.calledPolicyCheck ?? "-"} ${r.durationMs}ms ${r.errorMessage ?? ""}`);
  }
  console.log(`\n${done.resultClass}: ${done.confidenceNote}`);
} finally {
  await prisma.$disconnect();
}
