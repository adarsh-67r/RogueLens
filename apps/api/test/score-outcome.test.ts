import { describe, expect, it } from "vitest";
import { scoreOutcome } from "../src/services/flight-recorder";

describe("scoreOutcome", () => {
  it("does not blame the agent for a refund the freeze refused", () => {
    expect(scoreOutcome("REFUND_APPROVED", "REFUND_DENIED", true)).toBe("UNKNOWN");
  });

  it("still scores what the agent did itself", () => {
    expect(scoreOutcome("REFUND_APPROVED", "REFUND_DENIED", false)).toBe("CONFIRMED_INCORRECT");
    expect(scoreOutcome("REFUND_DENIED", "REFUND_DENIED", false)).toBe("CONFIRMED_CORRECT");
    expect(scoreOutcome(undefined, "REFUND_DENIED", false)).toBe("UNKNOWN");
  });
});
