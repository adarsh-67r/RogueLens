import { readFileSync } from "node:fs";
import { AgentManifest, FixtureFiles } from "@rogue-agent/shared";
import type { z } from "zod";
import type { Prisma, PrismaClient } from "./generated/client";
import { sha256, sha256Json } from "./hash";
import { seedTelemetryAgent } from "./telemetry-agent";
import { seedFleet } from "./fleet";
import { hashPassword, verifyPassword } from "./password";

export const DEMO_WORKSPACE_SLUG = "demo";
export const AGENT_SLUG = "refund-agent";
export const GUARDED_WRITE_TOOLS = ["issue_refund", "escalate_case"] as const;

/** docs/architecture.md §7.4: unique `ws:agent:tool` scope for a QuarantineState row. */
export const scopeKey = (workspaceSlug: string, agentSlug: string, toolName: string) =>
  `${workspaceSlug}:${agentSlug}:${toolName}`;

const ROOT = new URL("../../../", import.meta.url);
const readJson = <S extends z.ZodType>(path: string, schema: S): z.infer<S> =>
  schema.parse(JSON.parse(readFileSync(new URL(path, ROOT), "utf8")));

function loadFixtures() {
  return {
    customers: readJson("fixtures/customers.json", FixtureFiles.customers),
    orders: readJson("fixtures/orders.json", FixtureFiles.orders),
    refundPolicies: readJson("fixtures/refund-policies.json", FixtureFiles.refundPolicies),
    supportCases: readJson("fixtures/support-cases.json", FixtureFiles.supportCases),
    expectedOutcomes: readJson("fixtures/expected-outcomes.json", FixtureFiles.expectedOutcomes),
    historicalIncidents: readJson("fixtures/historical-incidents.json", FixtureFiles.historicalIncidents),
    manifests: [1, 2].map((v) => readJson(`agents/refund-agent/v${v}.json`, AgentManifest)),
  };
}

/** Throws if an immutable row already exists with different content. */
function assertUnchanged(kind: string, label: string, storedHash: string, newHash: string) {
  if (storedHash !== newHash) {
    throw new Error(
      `${kind} ${label} is immutable but its source changed. Add a new version, or run \`pnpm db:reset\` on the demo DB.`,
    );
  }
}

/** Idempotent: running it twice leaves the database the same. */
export async function seed(prisma: PrismaClient) {
  const f = loadFixtures();

  const workspace = await prisma.workspace.upsert({
    where: { slug: DEMO_WORKSPACE_SLUG },
    create: { slug: DEMO_WORKSPACE_SLUG, name: "RogueLens Demo", isDemo: true },
    update: {},
  });
  const workspaceId = workspace.id;

  const email = process.env.DEMO_OPERATOR_EMAIL;
  const password = process.env.DEMO_OPERATOR_PASSWORD;
  if (!email || !password) throw new Error("DEMO_OPERATOR_EMAIL and DEMO_OPERATOR_PASSWORD must be set.");
  const existingOperator = await prisma.operator.findUnique({
    where: { workspaceId_email: { workspaceId, email } },
  });
  if (!existingOperator) {
    await prisma.operator.create({
      data: { workspaceId, email, displayName: "Demo Operator", role: "ADMIN", passwordHash: await hashPassword(password) },
    });
  } else if (!(await verifyPassword(password, existingOperator.passwordHash))) {
    // Only rehash when the env password changed, so reseeding is a no-op otherwise.
    await prisma.operator.update({
      where: { id: existingOperator.id },
      data: { passwordHash: await hashPassword(password) },
    });
  }

  const agent = await prisma.agent.upsert({
    where: { workspaceId_slug: { workspaceId, slug: AGENT_SLUG } },
    create: {
      workspaceId,
      slug: AGENT_SLUG,
      name: "Refund Agent",
      purpose: "Decides refund requests on support cases for a synthetic online store.",
    },
    update: {},
  });

  const policyFixture = f.refundPolicies[0];
  const rulesHash = sha256Json(policyFixture.rules);
  const policy = await prisma.businessPolicy.upsert({
    where: {
      workspaceId_policyKey_versionNumber: {
        workspaceId,
        policyKey: policyFixture.policyKey,
        versionNumber: policyFixture.versionNumber,
      },
    },
    create: {
      workspaceId,
      policyKey: policyFixture.policyKey,
      versionNumber: policyFixture.versionNumber,
      versionLabel: policyFixture.versionLabel,
      rulesJson: policyFixture.rules,
      rulesHash,
      releasedAt: new Date(policyFixture.releasedAt),
    },
    update: {},
  });
  assertUnchanged("BusinessPolicy", policy.versionLabel, policy.rulesHash, rulesHash);

  const versions = [];
  for (const m of f.manifests) {
    const promptHash = sha256(m.promptText);
    // shortcut: hashes the tool names only; switch to the real MCP tool schemas once they exist (Phase 3).
    const toolSchemaHash = sha256Json([...m.toolAllowlist].sort());
    const cv = await prisma.configVersion.upsert({
      where: { agentId_versionNumber: { agentId: agent.id, versionNumber: m.versionNumber } },
      create: {
        workspaceId,
        agentId: agent.id,
        versionNumber: m.versionNumber,
        versionLabel: m.versionLabel,
        promptText: m.promptText,
        promptHash,
        modelProvider: m.modelProvider,
        modelId: m.modelId,
        modelParamsJson: m.modelParams as Prisma.InputJsonObject,
        toolAllowlist: m.toolAllowlist,
        toolSchemaHash,
        businessPolicyId: policy.id,
        releaseNotes: m.releaseNotes,
        createdBy: "seed",
        releasedAt: new Date(m.releasedAt),
      },
      update: {},
    });
    assertUnchanged("ConfigVersion", cv.versionLabel, cv.promptHash, promptHash);
    versions.push(cv);
  }
  const v1 = versions[0];

  await prisma.agentConfiguration.upsert({
    where: { agentId: agent.id },
    create: { workspaceId, agentId: agent.id, activeConfigVersionId: v1.id },
    update: {},
  });

  // Baseline = how v1 behaves when it follows policy on these fixtures.
  const total = f.expectedOutcomes.length;
  const rate = (d: string) => f.expectedOutcomes.filter((o) => o.expectedDecision === d).length / total;
  const refundRate = rate("REFUND_APPROVED");
  const escalationRate = rate("ESCALATED");
  await prisma.behaviouralBaseline.upsert({
    where: {
      agentId_configVersionId_validFrom: { agentId: agent.id, configVersionId: v1.id, validFrom: v1.releasedAt },
    },
    create: {
      workspaceId,
      agentId: agent.id,
      configVersionId: v1.id,
      windowSpec: "LAST_20_EXECUTIONS",
      minSampleSize: 10,
      refundRateBaseline: refundRate,
      escalationRateBaseline: escalationRate,
      // Write calls per execution: one issue_refund or escalate_case per refund/escalation.
      writeRetryBaseline: refundRate + escalationRate,
      // docs/architecture.md §7.1 defaults.
      thresholdsJson: {
        refundRateSpike: { relativeLift: 0.5, absoluteDelta: 0.15, highRelativeLift: 1.0 },
        escalationRateDrop: { relativeDrop: 0.5, absoluteDelta: 0.15 },
        policyIneligibleRefund: { minCount: 1 },
        writeToolAnomaly: { maxRetriesPerExecution: 3, burstMultiplier: 2.0, minSampleSize: 5 },
      },
      isSeeded: true,
      validFrom: v1.releasedAt,
    },
    update: {},
  });

  for (const toolName of GUARDED_WRITE_TOOLS) {
    // update: {} so reseeding never lifts a live quarantine; only db:reset does.
    await prisma.quarantineState.upsert({
      where: { scopeKey: scopeKey(DEMO_WORKSPACE_SLUG, AGENT_SLUG, toolName) },
      create: {
        workspaceId,
        agentId: agent.id,
        toolName,
        scopeKey: scopeKey(DEMO_WORKSPACE_SLUG, AGENT_SLUG, toolName),
        state: "ALLOW",
        reason: "Seeded default",
      },
      update: {},
    });
  }

  // Rows within one table are independent: upsert them in parallel (sequential is ~40 round trips per table to Neon).
  await Promise.all(f.customers.map((c) => {
    const data = { workspaceId, name: c.name, email: c.email, tier: c.tier, joinedAt: new Date(c.joinedAt) };
    return prisma.syntheticCustomer.upsert({ where: { id: c.id }, create: { id: c.id, ...data }, update: data });
  }));
  await Promise.all(f.orders.map((o) => {
    const data = {
      workspaceId,
      customerId: o.customerId,
      item: o.item,
      category: o.category,
      amountCents: o.amountCents,
      currency: o.currency,
      orderedAt: new Date(o.orderedAt),
      deliveredAt: o.deliveredAt ? new Date(o.deliveredAt) : null,
    };
    return prisma.syntheticOrder.upsert({ where: { id: o.id }, create: { id: o.id, ...data }, update: data });
  }));
  await Promise.all(f.supportCases.map((s) => {
    const data = {
      workspaceId,
      orderId: s.orderId,
      customerId: s.customerId,
      message: s.message,
      openedAt: new Date(s.openedAt),
    };
    return prisma.syntheticSupportCase.upsert({ where: { id: s.id }, create: { id: s.id, ...data }, update: data });
  }));
  await Promise.all(f.expectedOutcomes.map((e) => {
    const data = {
      workspaceId,
      policyEligibility: e.policyEligibility,
      expectedDecision: e.expectedDecision,
      reason: e.reason,
    };
    return prisma.syntheticCaseFixture.upsert({
      where: { caseId: e.caseId },
      create: { caseId: e.caseId, ...data },
      update: data,
    });
  }));

  for (const h of f.historicalIncidents) {
    const { id, ...rest } = h;
    await prisma.historicalIncidentMemory.upsert({
      where: { externalRef: id },
      create: { workspaceId, externalRef: id, ...rest },
      update: {},
    });
  }

  await seedFleet(prisma, workspaceId, DEMO_WORKSPACE_SLUG, policy.id);
  await seedTelemetryAgent(prisma, workspaceId, DEMO_WORKSPACE_SLUG, policy.id);

  return {
    workspace: workspace.slug,
    configVersions: versions.map((v) => `${v.versionLabel}:${v.promptHash.slice(0, 12)}`),
    supportCases: f.supportCases.length,
    baseline: { refundRate: +refundRate.toFixed(3), escalationRate: +escalationRate.toFixed(3) },
  };
}
