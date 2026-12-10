import { z } from "zod";

// Mirrors docs/architecture.md §6.2. Keep the two in sync.
export const OperatorRole = z.enum(["ADMIN", "OPERATOR"]);
export const AgentStatus = z.enum(["ACTIVE", "PAUSED"]);
export const ExecutionStatus = z.enum(["RUNNING", "SUCCEEDED", "FAILED", "CANCELLED", "PARTIAL"]);
export const EventSource = z.enum(["TRUEFORGE", "MCP", "APPLICATION", "BUSINESS_SIMULATOR"]);
export const AccessClass = z.enum(["READ", "GUARDED_WRITE"]);
export const ToolResultStatus = z.enum(["SUCCESS", "ERROR", "DENIED", "PENDING"]);
export const GuardDecision = z.enum(["ALLOW", "BLOCK", "REQUIRE_APPROVAL", "N_A"]);
export const DecisionType = z.enum(["REFUND_APPROVED", "REFUND_DENIED", "ESCALATED", "NO_ACTION"]);
export const PolicyEligibility = z.enum(["ELIGIBLE", "INELIGIBLE", "AMBIGUOUS"]);
export const OutcomeState = z.enum([
  "PENDING", "COMPLETED", "HUMAN_REVERSED", "CONFIRMED_CORRECT", "CONFIRMED_INCORRECT", "UNKNOWN",
]);
export const Severity = z.enum(["LOW", "MEDIUM", "HIGH"]);
export const IncidentStatus = z.enum([
  "OPEN", "INVESTIGATING", "AWAITING_APPROVAL", "CONTAINED", "RESOLVED", "DISMISSED",
]);
export const InvestigationStatus = z.enum([
  "QUEUED", "RUNNING", "INTERRUPTED", "COMPLETE", "PARTIAL", "INCONCLUSIVE", "FAILED",
]);
export const SpecialistRole = z.enum(["BEHAVIOUR", "CONFIGURATION", "IMPACT"]);
export const StepStatus = z.enum(["PENDING", "RUNNING", "SUCCEEDED", "PARTIAL", "FAILED"]);
export const ReplayResultClass = z.enum(["SUPPORTED_DIFFERENCE", "NO_DIFFERENCE", "INCONCLUSIVE", "FAILED"]);
export const ReplayRunStatus = z.enum(["SUCCEEDED", "FAILED", "INCONCLUSIVE"]);
export const QuarantineStateValue = z.enum(["ALLOW", "REQUIRE_APPROVAL", "BLOCK"]);
export const ApprovalActionType = z.enum(["QUARANTINE_TOOL", "RESTORE_TOOL", "SWITCH_CONFIG_VERSION"]);
export const ApprovalStatus = z.enum(["PENDING", "APPROVED", "REJECTED", "EXPIRED", "EXECUTED", "FAILED"]);
export const ActorType = z.enum(["OPERATOR", "SYSTEM", "AGENT", "MCP_GUARD"]);
export const CustomerTier = z.enum(["STANDARD", "SILVER", "GOLD"]);
