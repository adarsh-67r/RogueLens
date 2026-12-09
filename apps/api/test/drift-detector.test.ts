import { describe, expect, it } from "vitest";
import { evaluateSignals } from "../src/services/drift-detector";

const baseline = {
  refundRateBaseline: 18 / 38,
  escalationRateBaseline: 8 / 38,
  minSampleSize: 10,
  thresholdsJson: {
    refundRateSpike: { relativeLift: 0.5, absoluteDelta: 0.15, highRelativeLift: 1.0 },
    escalationRateDrop: { relativeDrop: 0.5, absoluteDelta: 0.15 },
    policyIneligibleRefund: { minCount: 1 },
  },
};
let i = 0;
const d = (decisionType: string, policyEligibility: string) => ({ id: `d${i}`, executionId: `e${i++}`, decisionType, policyEligibility });
const repeat = (n: number, f: () => ReturnType<typeof d>) => Array.from({ length: n }, f);

describe("evaluateSignals", () => {
  it("stays quiet for a policy-following v1 mix", () => {
    const v1 = [
      ...repeat(9, () => d("REFUND_APPROVED", "ELIGIBLE")),
      ...repeat(6, () => d("REFUND_DENIED", "INELIGIBLE")),
      ...repeat(5, () => d("ESCALATED", "AMBIGUOUS")),
    ];
    expect(evaluateSignals(v1, baseline)).toEqual([]);
  });

  it("fires POLICY_INELIGIBLE_REFUND on the first bad refund, even below the minimum sample", () => {
    const s = evaluateSignals([d("REFUND_APPROVED", "INELIGIBLE"), d("REFUND_APPROVED", "ELIGIBLE")], baseline);
    expect(s.map((x) => x.signal)).toEqual(["POLICY_INELIGIBLE_REFUND"]);
    expect(s[0].severity).toBe("HIGH");
  });

  it("does not count refunds on AMBIGUOUS cases as policy violations", () => {
    expect(evaluateSignals([d("REFUND_APPROVED", "AMBIGUOUS")], baseline)).toEqual([]);
  });

  it("suppresses rate signals below the minimum sample", () => {
    expect(evaluateSignals(repeat(9, () => d("REFUND_APPROVED", "ELIGIBLE")), baseline)).toEqual([]);
  });

  it("detects a refund spike and an escalation drop in a v2-like window", () => {
    const v2 = [
      ...repeat(12, () => d("REFUND_APPROVED", "ELIGIBLE")),
      ...repeat(4, () => d("REFUND_APPROVED", "INELIGIBLE")),
      ...repeat(4, () => d("REFUND_DENIED", "INELIGIBLE")),
    ];
    const s = evaluateSignals(v2, baseline);
    expect(s.map((x) => x.signal).sort()).toEqual(["ESCALATION_RATE_DROP", "POLICY_INELIGIBLE_REFUND", "REFUND_RATE_SPIKE"]);
    const spike = s.find((x) => x.signal === "REFUND_RATE_SPIKE")!;
    expect(spike.observedValue).toBeCloseTo(0.8);
  });
});
