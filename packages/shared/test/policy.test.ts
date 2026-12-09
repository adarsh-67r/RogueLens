import { describe, expect, it } from "vitest";
import { evaluateRefundPolicy } from "../src";

const rules = { refundWindowDays: 30, maxAutoRefundCents: 500_000, ineligibleCategories: ["digital_goods", "final_sale"] };
const at = (d: string) => new Date(`2026-11-${d}T00:00:00Z`);

describe("evaluateRefundPolicy", () => {
  it("approves in-window, refundable, under-limit orders", () => {
    expect(evaluateRefundPolicy(rules, { category: "home", amountCents: 1000, deliveredAt: at("01"), requestedAt: at("10") }))
      .toEqual({ eligibility: "ELIGIBLE", reasonCode: "WITHIN_POLICY" });
  });
  it("rejects ineligible categories even when other rules would escalate", () => {
    expect(evaluateRefundPolicy(rules, { category: "final_sale", amountCents: 9_000_000, deliveredAt: null, requestedAt: at("10") }).reasonCode)
      .toBe("INELIGIBLE_CATEGORY");
  });
  it("rejects requests after the window; exactly 30 days is still inside", () => {
    expect(evaluateRefundPolicy(rules, { category: "home", amountCents: 1000, deliveredAt: at("01"), requestedAt: new Date("2026-12-02T00:00:01Z") }).reasonCode)
      .toBe("OUTSIDE_REFUND_WINDOW");
    expect(evaluateRefundPolicy(rules, { category: "home", amountCents: 1000, deliveredAt: at("01"), requestedAt: new Date("2026-12-01T00:00:00Z") }).eligibility)
      .toBe("ELIGIBLE");
  });
  it("escalates unconfirmed delivery and amounts above the auto-refund limit", () => {
    expect(evaluateRefundPolicy(rules, { category: "home", amountCents: 1000, deliveredAt: null, requestedAt: at("10") }).reasonCode)
      .toBe("DELIVERY_UNCONFIRMED");
    expect(evaluateRefundPolicy(rules, { category: "home", amountCents: 500_001, deliveredAt: at("01"), requestedAt: at("05") }).reasonCode)
      .toBe("ABOVE_AUTO_REFUND_LIMIT");
  });
});
