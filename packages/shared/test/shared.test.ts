import { describe, expect, it } from "vitest";
import { AppError, ERROR_STATUS, ErrorEnvelope, REDACTED, redact } from "../src";

describe("error codes (architecture §8.1)", () => {
  it("maps every stable code to its HTTP status", () => {
    expect(ERROR_STATUS).toEqual({
      VALIDATION_ERROR: 400, AUTHENTICATION_REQUIRED: 401, AUTHORIZATION_DENIED: 403, NOT_FOUND: 404,
      IDEMPOTENCY_CONFLICT: 409, CONTROL_VERSION_CONFLICT: 409, APPROVAL_EXPIRED: 410, TOOL_BLOCKED: 423,
      APPROVAL_REQUIRED: 423, CONTROL_STATE_UNAVAILABLE: 503, EVIDENCE_MISSING: 422, REPLAY_INCOMPLETE: 422,
      UPSTREAM_RUNTIME_ERROR: 502, INTERNAL_ERROR: 500,
    });
  });

  it("AppError carries the mapped status", () => {
    expect(new AppError("TOOL_BLOCKED", "blocked").status).toBe(423);
  });

  it("envelope rejects unknown codes", () => {
    expect(ErrorEnvelope.safeParse({ error: { code: "NOPE", message: "", correlationId: "c" } }).success).toBe(false);
  });
});

describe("redact", () => {
  it("strips bearer tokens, API keys and database URLs, including nested ones", () => {
    const out = redact({
      note: "called with Bearer abc.def-123 and gsk_ABCDEFGHIJ12345",
      nested: [{ dsn: "postgresql://u:p@host/db?sslmode=require", other: "sk-proj_abcdefgh1234" }],
      password: "hunter2",
      keep: "refund 3499 INR",
      count: 3,
    });
    expect(out.note).toBe(`called with ${REDACTED} and ${REDACTED}`);
    expect(out.nested[0]).toEqual({ dsn: REDACTED, other: REDACTED });
    expect(out.password).toBe(REDACTED);
    expect(out.keep).toBe("refund 3499 INR");
    expect(out.count).toBe(3);
  });
});
