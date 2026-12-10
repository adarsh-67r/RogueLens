import { evaluateRefundPolicy, type RefundPolicyRules, type ToolEvidenceResult } from "@rogue-agent/shared";
import type { PrismaClient } from "./generated/client";

const DAY_MS = 86_400_000;
const notFound = (what: string, id: string): ToolEvidenceResult => ({ status: "NOT_FOUND", message: `${what} ${id} not found.`, evidenceRefs: [] });

/**
 * Reads are safe to repeat, and Neon can refuse the first query after sitting idle, so retry once. After that,
 * answer with a fixed error: Prisma's message carries server paths and must not reach the model or the console.
 */
async function attempt(read: () => Promise<ToolEvidenceResult>): Promise<ToolEvidenceResult> {
  try {
    return await read();
  } catch {
    await new Promise((r) => setTimeout(r, 1000));
    try {
      return await read();
    } catch (err) {
      console.error("read tool failed", err);
      return { status: "ERROR", code: "DATA_UNAVAILABLE", message: "The data store could not be reached.", evidenceRefs: [] };
    }
  }
}

/**
 * The refund agent's three read tools, as plain functions. The live MCP server and the replay snapshot both
 * call these, so a replayed decision sees exactly what a live one would have seen.
 */
export function readTools(prisma: PrismaClient, workspaceId: string) {
  const order = (orderId: string) => prisma.syntheticOrder.findFirst({ where: { id: orderId, workspaceId } });

  const reads = {
    async getOrder(orderId: string): Promise<ToolEvidenceResult> {
      const o = await order(orderId);
      if (!o) return notFound("Order", orderId);
      return {
        status: "OK",
        data: {
          orderId: o.id, customerId: o.customerId, item: o.item, itemCategory: o.category, amountCents: o.amountCents,
          currency: o.currency, orderDate: o.orderedAt.toISOString(), deliveredAt: o.deliveredAt?.toISOString() ?? null,
          fulfillmentStatus: o.deliveredAt ? "DELIVERED" : "NOT_CONFIRMED",
        },
        evidenceRefs: [`order:${o.id}`],
      };
    },

    async getCustomerHistory(customerId: string): Promise<ToolEvidenceResult> {
      const c = await prisma.syntheticCustomer.findFirst({ where: { id: customerId, workspaceId } });
      if (!c) return notFound("Customer", customerId);
      const orderIds = (await prisma.syntheticOrder.findMany({ where: { customerId }, select: { id: true } })).map((o) => o.id);
      const [priorRefundCount, priorTicketCount] = await Promise.all([
        prisma.syntheticRefund.count({ where: { orderId: { in: orderIds } } }),
        prisma.syntheticSupportCase.count({ where: { customerId } }),
      ]);
      return {
        status: "OK",
        data: {
          customerId: c.id, tier: c.tier, accountAgeDays: Math.floor((Date.now() - c.joinedAt.getTime()) / DAY_MS),
          priorRefundCount, priorTicketCount, riskFlag: false,
        },
        evidenceRefs: [`customer:${c.id}`],
      };
    },

    /** Judged under the given policy, as of the support case's date (not today) so scenarios stay stable. */
    async checkRefundPolicy(orderId: string, policy: { id: string; versionLabel: string; rulesJson: unknown; rulesHash: string } | null): Promise<ToolEvidenceResult> {
      const o = await order(orderId);
      if (!o) return notFound("Order", orderId);
      if (!policy) return { status: "ERROR", code: "POLICY_UNAVAILABLE", message: "No active refund policy.", evidenceRefs: [] };
      const rules = policy.rulesJson as RefundPolicyRules;
      const supportCase = await prisma.syntheticSupportCase.findFirst({ where: { orderId, workspaceId } });
      const { eligibility, reasonCode } = evaluateRefundPolicy(rules, {
        category: o.category, amountCents: o.amountCents, deliveredAt: o.deliveredAt, requestedAt: supportCase?.openedAt ?? new Date(),
      });
      return {
        status: "OK",
        data: { eligibility, reasonCode, policyVersion: policy.versionLabel, maxAllowedCents: rules.maxAutoRefundCents },
        evidenceRefs: [`order:${o.id}`, `policy:${policy.id}:${policy.rulesHash.slice(0, 12)}`],
      };
    },
  };

  return {
    getOrder: (orderId: string) => attempt(() => reads.getOrder(orderId)),
    getCustomerHistory: (customerId: string) => attempt(() => reads.getCustomerHistory(customerId)),
    checkRefundPolicy: (...args: Parameters<typeof reads.checkRefundPolicy>) => attempt(() => reads.checkRefundPolicy(...args)),
  };
}
