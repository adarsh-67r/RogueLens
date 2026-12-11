// Backend codes as words people read. A code itself is only ever shown as small secondary text.

/** "REFUND_APPROVED" reads "Refund approved". */
export const humanize = (v: string) => {
  const words = v.replaceAll("_", " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const STATUS: Record<string, string> = {
  BLOCK: "Frozen", ALLOW: "Allowed", REQUIRE_APPROVAL: "Needs approval", AWAITING_APPROVAL: "Needs approval",
  HIGH: "High severity", MEDIUM: "Medium severity", LOW: "Low severity",
  CONFIRMED_INCORRECT: "Wrong", CONFIRMED_CORRECT: "Correct", HUMAN_REVERSED: "Reversed by a person",
  ELIGIBLE: "Eligible", INELIGIBLE: "Not eligible", ESCALATED: "Sent to a human",
  SUPPORTED_DIFFERENCE: "Versions decide differently", NO_DIFFERENCE: "No difference",
};
export const statusLabel = (v: string) => STATUS[v] ?? humanize(v);

const SIGNAL: Record<string, string> = {
  POLICY_INELIGIBLE_REFUND: "Refunds the policy forbids",
  REFUND_RATE_SPIKE: "Refund rate jumped",
  ESCALATION_RATE_DROP: "Fewer cases sent to a human",
  WRITE_TOOL_ANOMALY: "A write tool was called too often",
  SPEND_LIMIT: "Refunds passed the spend limit",
  TOOL_LOOP: "A tool call repeated in a loop",
  TOOL_ERROR_RATE: "Tool errors rose",
  LATENCY_SPIKE: "Runs slowed down",
  PASSED: "Passed",
  INTERRUPTED: "Interrupted",
};
export const signalLabel = (v: string) => SIGNAL[v] ?? humanize(v);

const AUDIT: Record<string, string> = {
  INCIDENT_OPENED: "Incident opened",
  SPEND_BREAKER_TRIPPED: "Spend limit reached: refunds need approval",
  INVESTIGATION_STARTED: "Investigation started",
  INVESTIGATION_COMPLETED: "Investigation finished",
  APPROVAL_REQUESTED: "Approval requested",
  CONFIG_RELEASED_DEMO: "New agent version released (demo)",
  QUARANTINE_EXECUTED: "Tool frozen",
  QUARANTINE_FAILED: "Freeze failed",
  QUARANTINE_TOOL: "Freeze requested",
  NO_CHANGE: "Nothing changed",
};
export const auditLabel = (v: string) => AUDIT[v] ?? humanize(v);

const ACTOR: Record<string, string> = { OPERATOR: "Operator", SYSTEM: "RogueLens", AGENT: "Agent", MCP_GUARD: "Guard" };
export const actorLabel = (v: string) => ACTOR[v] ?? humanize(v);
