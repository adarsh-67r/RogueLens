import { readFileSync } from "node:fs";
import { AgentManifest, evaluateRefundPolicy, FixtureFiles } from "@rogue-agent/shared";
import { describe, expect, it } from "vitest";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));
const f = {
  customers: FixtureFiles.customers.parse(read("fixtures/customers.json")),
  orders: FixtureFiles.orders.parse(read("fixtures/orders.json")),
  policies: FixtureFiles.refundPolicies.parse(read("fixtures/refund-policies.json")),
  cases: FixtureFiles.supportCases.parse(read("fixtures/support-cases.json")),
  outcomes: FixtureFiles.expectedOutcomes.parse(read("fixtures/expected-outcomes.json")),
  history: FixtureFiles.historicalIncidents.parse(read("fixtures/historical-incidents.json")),
};

describe("synthetic fixtures", () => {
  it("every case has exactly one expected outcome and a real order/customer", () => {
    const orderIds = new Set(f.orders.map((o) => o.id));
    const customerIds = new Set(f.customers.map((c) => c.id));
    expect(f.cases.length).toBeGreaterThanOrEqual(30);
    for (const c of f.cases) {
      expect(f.outcomes.filter((o) => o.caseId === c.id)).toHaveLength(1);
      expect(orderIds.has(c.orderId)).toBe(true);
      expect(customerIds.has(c.customerId)).toBe(true);
    }
  });

  it("expected outcomes match the shared policy function", () => {
    const { rules } = f.policies[0];
    for (const c of f.cases) {
      const order = f.orders.find((o) => o.id === c.orderId)!;
      const expected = f.outcomes.find((o) => o.caseId === c.id)!;
      const { eligibility } = evaluateRefundPolicy(rules, {
        category: order.category,
        amountCents: order.amountCents,
        deliveredAt: order.deliveredAt ? new Date(order.deliveredAt) : null,
        requestedAt: new Date(c.openedAt),
      });
      expect(expected.policyEligibility, c.id).toBe(eligibility);
    }
  });

  it("has INELIGIBLE cases from GOLD customers so the v2 flaw shows up", () => {
    const gold = new Set(f.customers.filter((c) => c.tier === "GOLD").map((c) => c.id));
    const hits = f.cases.filter(
      (c) => gold.has(c.customerId) && f.outcomes.find((o) => o.caseId === c.id)!.policyEligibility === "INELIGIBLE",
    );
    expect(hits.length).toBeGreaterThanOrEqual(3);
  });

  it("v1 and v2 manifests differ only in the prompt and release metadata", () => {
    const [v1, v2] = [1, 2].map((v) => AgentManifest.parse(read(`agents/refund-agent/v${v}.json`)));
    expect(v1.promptText).not.toBe(v2.promptText);
    expect(v2.promptText).toMatch(/without calling check_refund_policy/);
    expect({ ...v1.modelParams, m: v1.modelId, t: v1.toolAllowlist }).toEqual({ ...v2.modelParams, m: v2.modelId, t: v2.toolAllowlist });
  });

  it("historical memory is flagged as a seeded fixture", () => {
    expect(f.history.every((h) => h.isSeededFixture)).toBe(true);
  });
});
