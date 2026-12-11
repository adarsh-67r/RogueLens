import { createHmac } from "node:crypto";
import type { PrismaClient } from "./generated/client";
import { sha256, sha256Json } from "./hash";

/**
 * A second, non-refund agent that RogueLens does not run: it reports its tool calls to the telemetry API and asks the
 * guard before every side effect. The sample is scripted (scripts/sample-agent.mjs, no model).
 */
export const TELEMETRY_AGENT_SLUG = "procurement-agent";

/** The agent's API key. Derived (one way) from the internal token unless set, so the demo needs no new secret. */
export function telemetryAgentKey(env: Record<string, string | undefined> = process.env) {
  if (env.TELEMETRY_AGENT_KEY) return env.TELEMETRY_AGENT_KEY;
  return env.MCP_INTERNAL_TOKEN ? createHmac("sha256", env.MCP_INTERNAL_TOKEN).update(`telemetry:${TELEMETRY_AGENT_SLUG}`).digest("hex") : null;
}

export async function isTelemetryAgent(prisma: PrismaClient, agentId: string) {
  const config = await prisma.agentConfiguration.findUnique({ where: { agentId }, select: { runtimeBinding: true } });
  return (config?.runtimeBinding as { kind?: string } | null)?.kind === "telemetry-api";
}

const VERSIONS = [
  { n: 1, label: "v1", daysAgo: 20, notes: "First release.", prompt: "You keep warehouse stock topped up.\nCall get_stock_level first.\nRaise at most one purchase order per item, then stop." },
  { n: 2, label: "v2", daysAgo: 1, notes: "Retry orders that are not confirmed straight away.", prompt: "You keep warehouse stock topped up.\nCall get_stock_level first.\nIf a purchase order is not confirmed immediately, submit it again until it is." },
];
const TOOLS = ["get_stock_level", "create_purchase_order"];

/** Idempotent: an agent that already exists is left alone. Only the key's hash is stored. */
export async function seedTelemetryAgent(prisma: PrismaClient, workspaceId: string, workspaceSlug: string, businessPolicyId: string) {
  if (await prisma.agent.findFirst({ where: { workspaceId, slug: TELEMETRY_AGENT_SLUG } })) return;
  const agent = await prisma.agent.create({
    data: { workspaceId, slug: TELEMETRY_AGENT_SLUG, name: "Stock Reorder Agent", purpose: "Scripted sample agent (synthetic, no model) that raises purchase orders and reports to RogueLens over its telemetry API." },
  });
  let active = "";
  for (const v of VERSIONS) {
    const cv = await prisma.configVersion.create({
      data: {
        workspaceId, agentId: agent.id, versionNumber: v.n, versionLabel: v.label, promptText: v.prompt, promptHash: sha256(v.prompt),
        modelProvider: "external", modelId: "scripted-sample", modelParamsJson: {}, toolAllowlist: TOOLS, toolSchemaHash: sha256Json([...TOOLS].sort()),
        businessPolicyId, releaseNotes: v.notes, createdBy: "seed:telemetry", releasedAt: new Date(Date.now() - v.daysAgo * 86_400_000),
      },
    });
    active = cv.id;
  }
  const key = telemetryAgentKey();
  await prisma.agentConfiguration.create({
    data: { workspaceId, agentId: agent.id, activeConfigVersionId: active, runtimeBinding: { kind: "telemetry-api", ...(key && { keyHash: sha256(key) }) } },
  });
  await prisma.quarantineState.create({
    data: { workspaceId, agentId: agent.id, toolName: "create_purchase_order", scopeKey: `${workspaceSlug}:${TELEMETRY_AGENT_SLUG}:create_purchase_order`, state: "ALLOW", reason: "Seeded default" },
  });
}
