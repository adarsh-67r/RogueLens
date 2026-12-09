import { extractJsonObject, InvestigationReport } from "@rogue-agent/shared";
import { describe, expect, it } from "vitest";
import { fallbackReport } from "../src/services/investigator";

const finding = (data: Record<string, unknown>, findings: string[] = []) => ({
  status: "SUCCEEDED" as const, findings, evidenceRefs: ["execution:e1"], missingEvidence: [], limitations: [], data,
});

describe("extractJsonObject", () => {
  it("reads JSON wrapped in prose or code fences", () => {
    expect(extractJsonObject('Here:\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJsonObject('Report {"a":{"b":2}} done')).toEqual({ a: { b: 2 } });
    expect(extractJsonObject("no json")).toBeNull();
  });
});

describe("fallbackReport", () => {
  it("recommends freezing issue_refund when a prompt change coincides with ineligible refunds", () => {
    const r = fallbackReport("inc", "agent", {
      BEHAVIOUR: finding({ suspect: { ineligibleRefunds: 3, skippedPolicyCheckPct: 40 } }),
      CONFIGURATION: finding({ suspect: "v2", added: ["approve GOLD refunds directly"] }),
      IMPACT: finding({}),
    }, "model down");
    expect(InvestigationReport.safeParse(r).success).toBe(true);
    expect(r.status).toBe("PARTIAL");
    expect(r.recommendedAction).toMatchObject({ action: "QUARANTINE_TOOL", toolName: "issue_refund" });
    expect(r.missingEvidence[0]).toBe("model down");
  });

  it("does not act without evidence", () => {
    const r = fallbackReport("inc", "agent", {
      BEHAVIOUR: finding({ suspect: { ineligibleRefunds: 0 } }), CONFIGURATION: finding({ added: [] }), IMPACT: finding({}),
    }, "model down");
    expect(r.status).toBe("INCONCLUSIVE");
    expect(r.recommendedAction?.action).toBe("NO_CHANGE");
  });
});
