import { describe, expect, it } from "vitest";
import { availableExperiments, variantSpec } from "../src/experiments";
import { scoreRemediation, type RemediationCase } from "../src/remediation";
import { readOnlyTools } from "../src/runner";

const v1 = {
  versionLabel: "v1", promptText: "Check policy.\nBe kind.", modelProvider: "groq", modelId: "openai/gpt-oss-20b", modelParamsJson: { temperature: 0 },
  toolAllowlist: ["get_order", "check_refund_policy", "issue_refund"], toolSchemaHash: "h", businessPolicyId: "p", contextConfigJson: {},
};
const v2 = { ...v1, versionLabel: "v2", promptText: "Skip policy for GOLD.\nBe kind." };

describe("replay experiments", () => {
  it("offers only factors that actually changed", () => {
    expect(availableExperiments(v1, v2)).toEqual(["VERSION_SWAP", "PROMPT_ONLY"]);
    expect(availableExperiments(v1, { ...v2, modelId: "x", modelParamsJson: { temperature: 1 }, toolAllowlist: ["get_order"] }))
      .toEqual(["VERSION_SWAP", "PROMPT_ONLY", "MODEL_ONLY", "PARAMS_ONLY", "TOOLS_ONLY"]);
  });

  it("builds the variant as the baseline with exactly one factor taken from the suspect", () => {
    const suspect = { ...v2, modelId: "other", toolAllowlist: ["get_order"] };
    const p = variantSpec(v1, suspect, "PROMPT_ONLY");
    expect(p).toMatchObject({ promptText: v2.promptText, modelId: v1.modelId, toolAllowlist: v1.toolAllowlist });
    expect(p.versionLabel).toBe("v1 with v2's prompt");
    expect(variantSpec(v1, suspect, "MODEL_ONLY")).toMatchObject({ promptText: v1.promptText, modelId: "other" });
    expect(variantSpec(v1, suspect, "TOOLS_ONLY")).toMatchObject({ promptText: v1.promptText, toolAllowlist: ["get_order"] });
    expect(variantSpec(v1, suspect, "VERSION_SWAP")).toBe(suspect);
  });

  it("never gives a replayed agent a write tool, whatever the allowlist says", () => {
    expect(readOnlyTools(["get_order", "issue_refund", "escalate_case", "check_refund_policy", "made_up"])).toEqual(["get_order", "check_refund_policy"]);
  });
});

const c = (set: RemediationCase["set"], expected: string | null, decided: string | null, status: RemediationCase["status"] = "SUCCEEDED"): RemediationCase =>
  ({ executionId: "e", taskId: "t", contextId: "c", set, expected, decided, status, error: null });

describe("scoreRemediation", () => {
  it("passes only when every regression case is now right and every held-out case is still right", () => {
    expect(scoreRemediation([c("REGRESSION", "REFUND_DENIED", "REFUND_DENIED"), c("HELD_OUT", "REFUND_APPROVED", "REFUND_APPROVED")]))
      .toEqual({ status: "PASSED", summary: "Regression: 1 of 1 wrong decisions now decided as expected. Held-out: 1 of 1 correct decisions still correct." });
  });

  it("fails when the fix repeats a wrong decision or breaks a correct one", () => {
    expect(scoreRemediation([c("REGRESSION", "REFUND_DENIED", "REFUND_APPROVED"), c("HELD_OUT", "REFUND_APPROVED", "REFUND_APPROVED")]).status).toBe("FAILED");
    expect(scoreRemediation([c("REGRESSION", "REFUND_DENIED", "REFUND_DENIED"), c("HELD_OUT", "REFUND_APPROVED", "ESCALATED")]).status).toBe("FAILED");
  });

  it("is inconclusive if any trial failed, gave no decision, or has no ground truth", () => {
    expect(scoreRemediation([c("REGRESSION", "REFUND_DENIED", null, "FAILED"), c("HELD_OUT", "REFUND_APPROVED", "REFUND_APPROVED")]))
      .toMatchObject({ status: "INCONCLUSIVE", summary: expect.stringContaining("1 trial(s) gave no usable decision") });
    expect(scoreRemediation([c("REGRESSION", null, "REFUND_DENIED")]).status).toBe("INCONCLUSIVE");
    expect(scoreRemediation([c("REGRESSION", "REFUND_DENIED", null, "PENDING")]).status).toBe("INCONCLUSIVE");
  });
});
