import type { GuardOutcome } from "@rogue-agent/db";
import type { CallerIdentity } from "./identity";

export type { GuardOutcome };
/** Decides whether a guarded write may run. The MCP server only asks; the API owns the answer. */
export type GuardFn = (who: CallerIdentity, toolName: string) => Promise<GuardOutcome>;

const unavailable = (who: CallerIdentity, toolName: string, why: string): GuardOutcome => ({
  allow: false,
  result: {
    status: "DENIED",
    code: "CONTROL_STATE_UNAVAILABLE",
    message: `Could not reach the control guard (${why}); ${toolName} denied (fail closed).`,
    evidenceRefs: [`quarantine:${who.agentId}:${toolName}`],
  },
});

/** Calls POST /internal/guard/evaluate. Any failure (network, timeout, status, shape) denies the write. */
export function httpGuard(opts: { apiBaseUrl: string; token: string; timeoutMs?: number; fetchImpl?: typeof fetch }): GuardFn {
  const doFetch = opts.fetchImpl ?? fetch;
  return async (who, toolName) => {
    try {
      const res = await doFetch(new URL("/internal/guard/evaluate", opts.apiBaseUrl), {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${opts.token}` },
        body: JSON.stringify({ workspaceId: who.workspaceId, agentId: who.agentId, executionId: who.executionId, toolName }),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 3000),
      });
      if (!res.ok) return unavailable(who, toolName, `HTTP ${res.status}`);
      const body = (await res.json()) as GuardOutcome;
      if (body?.allow === true && Number.isInteger(body.controlVersion)) return body;
      if (body?.allow === false && body.result?.status) return body;
      return unavailable(who, toolName, "malformed response");
    } catch (err) {
      return unavailable(who, toolName, err instanceof Error ? err.name : "error");
    }
  };
}
