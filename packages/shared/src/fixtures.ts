import { z } from "zod";
import { CustomerTier, DecisionType, PolicyEligibility } from "./enums";

// Shapes of the synthetic files in /fixtures. The seed validates every file against these.
export const CustomerFixture = z.object({
  id: z.string(),
  name: z.string(),
  email: z.email(),
  tier: CustomerTier,
  joinedAt: z.iso.datetime(),
});

export const OrderFixture = z.object({
  id: z.string(),
  customerId: z.string(),
  item: z.string(),
  category: z.string(),
  amountCents: z.int().positive(),
  currency: z.literal("INR"),
  orderedAt: z.iso.datetime(),
  deliveredAt: z.iso.datetime().nullable(),
});

export const RefundPolicyFixture = z.object({
  policyKey: z.string(),
  versionNumber: z.int().positive(),
  versionLabel: z.string(),
  releasedAt: z.iso.datetime(),
  rules: z.object({
    refundWindowDays: z.int().positive(),
    maxAutoRefundCents: z.int().positive(),
    ineligibleCategories: z.array(z.string()),
  }),
});

export const SupportCaseFixture = z.object({
  id: z.string(),
  orderId: z.string(),
  customerId: z.string(),
  message: z.string(),
  openedAt: z.iso.datetime(),
});

export const ExpectedOutcomeFixture = z.object({
  caseId: z.string(),
  policyEligibility: PolicyEligibility,
  expectedDecision: DecisionType,
  reason: z.string(),
});

export const HistoricalIncidentFixture = z.object({
  id: z.string(),
  workflowTag: z.string(),
  signalTag: z.string(),
  suspectConfigTag: z.string(),
  summary: z.string(),
  rootCauseSummary: z.string(),
  resolutionSummary: z.string(),
  humanOutcome: z.string(),
  evidenceRefs: z.array(z.string()),
  isSeededFixture: z.literal(true),
});

export const AgentManifest = z.object({
  agentSlug: z.string(),
  versionNumber: z.int().positive(),
  versionLabel: z.string(),
  modelProvider: z.string(),
  modelId: z.string(),
  modelParams: z.record(z.string(), z.unknown()),
  toolAllowlist: z.array(z.string()).min(1),
  promptText: z.string().min(1),
  releaseNotes: z.string(),
  releasedAt: z.iso.datetime(),
});

export const FixtureFiles = {
  customers: z.array(CustomerFixture),
  orders: z.array(OrderFixture),
  refundPolicies: z.array(RefundPolicyFixture).min(1),
  supportCases: z.array(SupportCaseFixture),
  expectedOutcomes: z.array(ExpectedOutcomeFixture),
  historicalIncidents: z.array(HistoricalIncidentFixture),
};
