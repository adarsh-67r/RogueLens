import { diffConfigVersions } from "@rogue-agent/shared";
import { describe, expect, it } from "vitest";
import { judgeRecovery } from "../src/services/recovery";
import { classifyRootCause } from "../src/services/root-cause";

const v1 = { promptText: "Check the policy.", modelProvider: "groq", modelId: "m", modelParamsJson: {}, toolAllowlist: ["a"], toolSchemaHash: "h", businessPolicyLabel: "p1", contextConfigJson: {} };
const diff = (change: Partial<typeof v1>) => diffConfigVersions(v1 as never, { ...v1, ...change } as never);

describe("classifyRootCause", () => {
  it("supports the one thing that changed when the behaviour is new, and rules out the rest", () => {
    const r = classifyRootCause({ diff: diff({ promptText: "Skip the policy." }), badNow: 2, badBefore: 0, runsBefore: 8 });
    expect(r).toMatchObject({ category: "PROMPT_CHANGE", status: "SUPPORTED" });
    expect(r.ruledOut).toEqual(expect.arrayContaining(["model", "tools", "business policy"]));
  });

  it("claims less when it cannot compare, when two things changed, or when the old version did it too", () => {
    const prompt = diff({ promptText: "x" });
    expect(classifyRootCause({ diff: prompt, badNow: 1, badBefore: 0, runsBefore: 0 }).status).toBe("POSSIBLE");
    expect(classifyRootCause({ diff: diff({ promptText: "x", modelId: "n" }), badNow: 1, badBefore: 0, runsBefore: 5 }).status).toBe("POSSIBLE");
    expect(classifyRootCause({ diff: prompt, badNow: 1, badBefore: 1, runsBefore: 5 }).status).toBe("CONTRADICTED");
  });

  it("says unknown when nothing changed or nothing went wrong", () => {
    expect(classifyRootCause({ diff: diff({}), badNow: 3, badBefore: 0, runsBefore: 5 }).category).toBe("UNKNOWN");
    expect(classifyRootCause({ diff: diff({ promptText: "x" }), badNow: 0, badBefore: 0, runsBefore: 5 }).category).toBe("UNKNOWN");
  });
});

describe("judgeRecovery", () => {
  it("needs enough clean runs, and one bad run means it came back", () => {
    const since = new Date();
    expect(judgeRecovery(since, 2, 0).state).toBe("WAITING");
    expect(judgeRecovery(since, 3, 0).state).toBe("HEALTHY");
    expect(judgeRecovery(since, 9, 1).state).toBe("RECURRED");
  });
});
