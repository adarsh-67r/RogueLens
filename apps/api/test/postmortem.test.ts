import { describe, expect, it } from "vitest";
import { buildPostmortem, type PostmortemInput } from "../src/services/postmortem";

const t = (iso: string) => new Date(`2026-12-11T${iso}Z`);
const base: PostmortemInput = {
  incident: {
    id: "9d80c246-ca44-49eb-b047-a2a0d3774e11", triggerSignal: "POLICY_INELIGIBLE_REFUND", severity: "HIGH", status: "RESOLVED",
    createdAt: t("10:00:00"), resolvedAt: t("10:20:00"), confidenceNote: "Signals correlate with v2.", agent: { name: "Refund Agent" },
    investigations: [{
      status: "COMPLETE", startedAt: t("10:00:05"), completedAt: t("10:00:40"), errorCode: null,
      reportJson: {
        origin: "MODEL", summary: "v2 skipped the policy check for GOLD customers.",
        facts: [{ statement: "Two ineligible refunds were issued.", evidenceRefs: ["execution:abc"] }],
        hypotheses: [{ statement: "The added prompt line caused it.", confidence: 0.9, limitations: ["One version pair observed."] }],
        recommendedAction: { action: "QUARANTINE_TOOL", toolName: "issue_refund", reason: "Stop further refunds." },
        limitations: ["Latency was not analysed."],
      },
    }],
    approvals: [
      { actionType: "RESTORE_TOOL", toolName: "issue_refund", status: "EXECUTED", requestedBy: "operator", decisionRationale: "v2 rolled back.", createdAt: t("10:19:00"), decidedAt: t("10:19:30"), executedAt: t("10:19:31") },
      { actionType: "QUARANTINE_TOOL", toolName: "issue_refund", status: "EXECUTED", requestedBy: "investigator-agent", decisionRationale: "Evidence reviewed.", createdAt: t("10:00:20"), decidedAt: t("10:01:00"), executedAt: t("10:01:02") },
    ],
    replayCases: [{ resultClass: "SUPPORTED_DIFFERENCE", interventionSummary: "v1 denied 3 of 3; v2 approved 3 of 3.", createdAt: t("10:05:00") }],
  },
  suspect: { versionLabel: "v2" },
  outcome: { firstBadAt: t("09:59:50"), detectedAt: t("10:00:00"), containedAt: t("10:01:02"), refundedInErrorCents: 849800, blockedAttempts: 3, blockedCents: 1234500 },
  evidence: { total: 8, verified: 8, changed: 0, missing: 0 },
  fixCheck: { status: "PASSED", summary: "3 of 3 wrong decisions now correct.", candidateLabel: "v1" },
  controls: [{ toolName: "issue_refund", state: "ALLOW" }],
  generatedAt: t("10:30:00"),
};

describe("buildPostmortem", () => {
  it("writes every section from stored records, in time order, with amounts in INR", () => {
    const md = buildPostmortem(base);
    for (const heading of ["# Postmortem: Refund Agent", "## Summary", "## Impact", "## Timeline", "## Findings", "## Evidence", "## Follow-ups"]) {
      expect(md).toContain(heading);
    }
    expect(md).toContain("INR 8,498.00");
    expect(md).toContain("INR 12,345.00");
    expect(md).toContain("Strong support");
    expect(md).not.toContain("90%"); // uncalibrated confidence is never a percentage
    expect(md).toContain("8 of 8 cited records unchanged");
    expect(md).toContain("SUPPORTED_DIFFERENCE");
    expect(md.indexOf("Tool frozen")).toBeLessThan(md.indexOf("Tool unfrozen"));
    expect(md).toContain("Detected after 10 s; contained 62 s after detection");
  });

  it("names the fallback model when one answered", () => {
    const inv = { ...base.incident.investigations[0], reportJson: { ...base.incident.investigations[0].reportJson!, fallbackModel: "other/model" } };
    expect(buildPostmortem({ ...base, incident: { ...base.incident, investigations: [inv] } })).toContain("fallback model (other/model)");
    expect(buildPostmortem(base)).not.toContain("fallback model");
  });

  it("labels a rules-based report and lists what is still open", () => {
    const inv = { ...base.incident.investigations[0], reportJson: { ...base.incident.investigations[0].reportJson!, origin: "RULES_FALLBACK" } };
    const md = buildPostmortem({
      ...base,
      incident: { ...base.incident, status: "CONTAINED", resolvedAt: null, investigations: [inv], approvals: base.incident.approvals.slice(1) },
      controls: [{ toolName: "issue_refund", state: "BLOCK" }],
      evidence: { total: 8, verified: 7, changed: 1, missing: 0 },
      fixCheck: null,
    });
    expect(md).toContain("rule-based");
    expect(md).toContain("Roll back v2");
    expect(md).toContain("Unfreeze issue_refund");
    expect(md).toContain("1 changed");
  });

  it("on a spend-limit incident, suggests no rollback and no 'no change' action", () => {
    const inv = { ...base.incident.investigations[0], reportJson: { ...base.incident.investigations[0].reportJson!, recommendedAction: { action: "NO_CHANGE", reason: "Nothing to change." } } };
    const md = buildPostmortem({
      ...base, fixCheck: null, controls: [{ toolName: "issue_refund", state: "REQUIRE_APPROVAL" }],
      incident: { ...base.incident, triggerSignal: "SPEND_LIMIT", status: "INVESTIGATING", resolvedAt: null, investigations: [inv], approvals: [] },
    });
    expect(md).not.toContain("Roll back");
    expect(md).not.toContain("NO_CHANGE");
    expect(md).toContain("Unfreeze issue_refund");
    expect(md).not.toContain(".;");
  });

  it("works before any investigation has run", () => {
    const md = buildPostmortem({ ...base, incident: { ...base.incident, status: "OPEN", investigations: [], approvals: [], replayCases: [] }, fixCheck: null });
    expect(md).toContain("No investigation has finished yet");
  });
});
