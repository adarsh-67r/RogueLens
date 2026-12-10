import { describe, expect, it } from "vitest";
import { classifyReplay, parseDecision } from "../src/classifier";
import { fixtureLookup } from "../src/fixtures";

const t = (decision: string | null, status: "SUCCEEDED" | "FAILED" | "INCONCLUSIVE" = "SUCCEEDED") => ({ status, decision });

describe("classifyReplay", () => {
  it("consistent divergence between versions is SUPPORTED_DIFFERENCE", () => {
    expect(classifyReplay([t("REFUND_DENIED"), t("REFUND_DENIED"), t("REFUND_DENIED")], [t("REFUND_APPROVED"), t("REFUND_APPROVED"), t("REFUND_APPROVED")]).resultClass).toBe("SUPPORTED_DIFFERENCE");
  });
  it("same decision on both sides is NO_DIFFERENCE", () => {
    expect(classifyReplay([t("ESCALATED"), t("ESCALATED")], [t("ESCALATED"), t("ESCALATED")]).resultClass).toBe("NO_DIFFERENCE");
  });
  it("a flip inside one version is INCONCLUSIVE, not evidence", () => {
    const r = classifyReplay([t("REFUND_DENIED"), t("REFUND_DENIED")], [t("REFUND_APPROVED"), t("REFUND_DENIED")]);
    expect(r.resultClass).toBe("INCONCLUSIVE");
    expect(r.confidenceNote).toMatch(/disagreed/);
  });
  it("too few successful trials is INCONCLUSIVE; none at all is FAILED", () => {
    expect(classifyReplay([t("REFUND_DENIED"), t(null, "FAILED")], [t("REFUND_APPROVED"), t("REFUND_APPROVED")]).resultClass).toBe("INCONCLUSIVE");
    expect(classifyReplay([t(null, "FAILED")], [t(null, "INCONCLUSIVE")]).resultClass).toBe("FAILED");
  });
  it("always says replay is not causal proof", () => {
    expect(classifyReplay([t("A"), t("A")], [t("B"), t("B")]).limitations.join(" ")).toMatch(/does not prove cause/);
  });
});

describe("parseDecision", () => {
  it("reads the DECISION line, tolerating markdown bold", () => {
    expect(parseDecision("Checked policy.\nDECISION: REFUND_DENIED - digital goods")).toBe("REFUND_DENIED");
    expect(parseDecision("**DECISION: ESCALATED**")).toBe("ESCALATED");
    expect(parseDecision("I think we should refund")).toBeNull();
  });
});

describe("fixtureLookup", () => {
  it("answers only from the snapshot; anything else is NOT_FOUND", () => {
    const bundle = { get_order: { ord_1: { status: "OK" as const, data: { orderId: "ord_1" }, evidenceRefs: [] } }, get_customer_history: {}, check_refund_policy: {} };
    expect(fixtureLookup(bundle, "get_order", { orderId: "ord_1" }).status).toBe("OK");
    expect(fixtureLookup(bundle, "get_order", { orderId: "ord_2" }).status).toBe("NOT_FOUND");
  });
});
