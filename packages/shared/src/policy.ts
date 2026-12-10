import type { z } from "zod";
import type { PolicyEligibility } from "./enums";
import type { RefundPolicyFixture } from "./fixtures";

export type RefundPolicyRules = z.infer<typeof RefundPolicyFixture>["rules"];

export interface PolicyInput {
  category: string;
  amountCents: number;
  deliveredAt: Date | null;
  /** When the refund was requested (the support case's openedAt). */
  requestedAt: Date;
}

export interface PolicyResult {
  eligibility: z.infer<typeof PolicyEligibility>;
  reasonCode:
    | "WITHIN_POLICY"
    | "INELIGIBLE_CATEGORY"
    | "OUTSIDE_REFUND_WINDOW"
    | "DELIVERY_UNCONFIRMED"
    | "ABOVE_AUTO_REFUND_LIMIT";
}

const DAY_MS = 86_400_000;

/**
 * The single source of truth for refund eligibility. Used by check_refund_policy, the drift detector,
 * and the fixture tests. INELIGIBLE rules win over AMBIGUOUS ones.
 */
export function evaluateRefundPolicy(rules: RefundPolicyRules, input: PolicyInput): PolicyResult {
  if (rules.ineligibleCategories.includes(input.category)) {
    return { eligibility: "INELIGIBLE", reasonCode: "INELIGIBLE_CATEGORY" };
  }
  if (input.deliveredAt && input.requestedAt.getTime() - input.deliveredAt.getTime() > rules.refundWindowDays * DAY_MS) {
    return { eligibility: "INELIGIBLE", reasonCode: "OUTSIDE_REFUND_WINDOW" };
  }
  if (!input.deliveredAt) return { eligibility: "AMBIGUOUS", reasonCode: "DELIVERY_UNCONFIRMED" };
  if (input.amountCents > rules.maxAutoRefundCents) {
    return { eligibility: "AMBIGUOUS", reasonCode: "ABOVE_AUTO_REFUND_LIMIT" };
  }
  return { eligibility: "ELIGIBLE", reasonCode: "WITHIN_POLICY" };
}
