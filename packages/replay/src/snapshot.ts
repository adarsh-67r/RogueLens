import { readTools, sha256Json, type Prisma, type PrismaClient } from "@rogue-agent/db";
import type { FixtureBundle } from "./fixtures";

const json = (v: unknown) => v as Prisma.InputJsonValue;

/**
 * Freezes the 8 inputs of one decision (architecture §5.3) before the agent acts, so its own refund can't
 * leak into what a replay sees. Read-tool results are captured for every read tool, called or not: a v2 run
 * that skipped check_refund_policy still gives a v1 replay the answer the policy check would have returned.
 * Immutable: a second call for the same execution returns the first snapshot.
 */
export async function captureDecisionContext(
  prisma: PrismaClient,
  exec: { id: string; workspaceId: string; configVersionId: string; businessPolicyId: string; taskId: string; taskInput: string },
) {
  const existing = await prisma.capturedDecisionContext.findUnique({ where: { executionId: exec.id } });
  if (existing) return existing;

  const [cv, policy, supportCase] = await Promise.all([
    prisma.configVersion.findUnique({ where: { id: exec.configVersionId } }),
    prisma.businessPolicy.findUnique({ where: { id: exec.businessPolicyId } }),
    prisma.syntheticSupportCase.findFirst({ where: { id: exec.taskId, workspaceId: exec.workspaceId } }),
  ]);
  const reads = readTools(prisma, exec.workspaceId);
  const fixtures: FixtureBundle = { get_order: {}, get_customer_history: {}, check_refund_policy: {} };
  if (supportCase) {
    const [order, customer, policyCheck] = await Promise.all([
      reads.getOrder(supportCase.orderId),
      reads.getCustomerHistory(supportCase.customerId),
      reads.checkRefundPolicy(supportCase.orderId, policy),
    ]);
    fixtures.get_order[supportCase.orderId] = order;
    fixtures.get_customer_history[supportCase.customerId] = customer;
    fixtures.check_refund_policy[supportCase.orderId] = policyCheck;
  }

  const body = {
    taskInputSnapshot: exec.taskInput,
    configVersionId: exec.configVersionId,
    businessPolicyId: exec.businessPolicyId,
    modelProvider: cv?.modelProvider ?? "",
    modelId: cv?.modelId ?? "",
    modelParamsJson: cv?.modelParamsJson ?? {},
    retrievedRefsJson: supportCase ? [`case:${supportCase.id}`, `order:${supportCase.orderId}`, `customer:${supportCase.customerId}`] : [],
    readToolFixturesJson: fixtures,
    toolSchemasJson: cv ? { toolAllowlist: cv.toolAllowlist, toolSchemaHash: cv.toolSchemaHash } : {},
    memoryRefsJson: [], // the refund agent has no memory; an empty list is a complete answer, not a gap
    envMetadataJson: { runtime: "trueforge@0.188.0", policyRulesHash: policy?.rulesHash ?? null, caseOpenedAt: supportCase?.openedAt.toISOString() ?? null },
  };

  const missingFields = [
    !exec.taskInput && "taskInput",
    !cv && "configVersion",
    !policy && "businessPolicy",
    !cv?.modelId && "model",
    !supportCase && "retrievedRefs",
    ...Object.entries(fixtures).flatMap(([tool, results]) => {
      const values = Object.values(results);
      return !values.length || values.some((r) => r.status !== "OK") ? [`readToolFixtures.${tool}`] : [];
    }),
    !cv && "toolSchemas",
  ].filter((f): f is string => typeof f === "string");

  return prisma.capturedDecisionContext.create({
    data: {
      ...body,
      workspaceId: exec.workspaceId,
      executionId: exec.id,
      modelParamsJson: json(body.modelParamsJson),
      retrievedRefsJson: json(body.retrievedRefsJson),
      readToolFixturesJson: json(fixtures),
      toolSchemasJson: json(body.toolSchemasJson),
      memoryRefsJson: json(body.memoryRefsJson),
      envMetadataJson: json(body.envMetadataJson),
      snapshotHash: sha256Json(body),
      isComplete: missingFields.length === 0,
      missingFields,
    },
  });
}
