const PATTERNS: RegExp[] = [
  /Bearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /\b(?:sk|gsk|pk|rk)[-_][A-Za-z0-9_-]{8,}/g,
  /\bpostgres(?:ql)?:\/\/[^\s"']+/gi,
];
const SECRET_KEYS = /^(authorization|password|passwordhash|token|tokenhash|api[_-]?key|secret|cookie)$/i;

export const REDACTED = "[REDACTED]";

/** Returns a deep copy with secrets removed. Run before logging or persisting any payload. */
export function redact<T>(value: T): T {
  if (typeof value === "string") {
    return PATTERNS.reduce<string>((s, re) => s.replace(re, REDACTED), value) as T;
  }
  if (Array.isArray(value)) return value.map(redact) as T;
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, SECRET_KEYS.test(k) ? REDACTED : redact(v)]),
    ) as T;
  }
  return value;
}
