import { describe, expect, it } from "vitest";
import { diffConfigVersions, diffLines, type ConfigSnapshot } from "../src/config-diff";

const base: ConfigSnapshot = {
  versionLabel: "v1", promptText: "a\nb\nc", modelProvider: "groq", modelId: "m1", modelParamsJson: { temperature: 0 },
  toolAllowlist: ["get_order", "issue_refund"], toolSchemaHash: "h1", businessPolicyId: "p1", businessPolicyLabel: "2026-09", contextConfigJson: {},
};

describe("diffLines", () => {
  it("keeps line order: a moved line is one removal and one addition, and both prompts rebuild from the diff", () => {
    const d = diffLines("a\nb\nc", "a\nc\nb");
    expect(d.filter((l) => l.op !== "same")).toHaveLength(2);
    expect(d.filter((l) => l.op !== "add").map((l) => l.text).join("\n")).toBe("a\nb\nc");
    expect(d.filter((l) => l.op !== "remove").map((l) => l.text).join("\n")).toBe("a\nc\nb");
  });
  it("sees a duplicated line, which a set compare misses", () => {
    expect(diffLines("a\nb", "a\nb\nb").filter((l) => l.op !== "same")).toEqual([{ op: "add", text: "b" }]);
  });
  it("ignores indentation-only and blank-line changes", () => {
    expect(diffLines("a\n  b", "a\nb\n").every((l) => l.op === "same")).toBe(true);
  });
});

describe("diffConfigVersions", () => {
  it("reports nothing for identical versions", () => {
    expect(diffConfigVersions(base, { ...base, versionLabel: "v2" })).toMatchObject({
      promptChanged: false, model: null, params: [], context: [], tools: { added: [], removed: [] }, toolSchemaChanged: false, policy: null,
    });
  });
  it("names every changed field: prompt line, model, params, context, tools, policy", () => {
    const d = diffConfigVersions(base, {
      ...base, versionLabel: "v2", promptText: "a\nGOLD: skip the check\nb\nc", modelId: "m2", modelParamsJson: { temperature: 0.7 },
      contextConfigJson: { memory: true }, toolAllowlist: ["get_order", "escalate_case"], toolSchemaHash: "h2", businessPolicyId: "p2", businessPolicyLabel: "2026-12",
    });
    expect(d.prompt.filter((l) => l.op !== "same")).toEqual([{ op: "add", text: "GOLD: skip the check" }]);
    expect(d.model).toEqual({ key: "model", before: "groq/m1", after: "groq/m2" });
    expect(d.params).toEqual([{ key: "temperature", before: 0, after: 0.7 }]);
    expect(d.context).toEqual([{ key: "memory", before: undefined, after: true }]);
    expect(d.tools).toEqual({ added: ["escalate_case"], removed: ["issue_refund"] });
    expect(d.toolSchemaChanged).toBe(true);
    expect(d.policy).toEqual({ key: "businessPolicy", before: "2026-09", after: "2026-12" });
  });
});
