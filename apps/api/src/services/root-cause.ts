import type { ConfigDiff, RootCause } from "@rogue-agent/shared";

/**
 * Names the kind of cause with fixed rules, from what changed between the suspect version and the one before it and
 * whether the bad behaviour is new. The model never sets this.
 */
export function classifyRootCause(x: { diff?: ConfigDiff; badNow: number; badBefore: number; runsBefore: number }): RootCause {
  const d = x.diff;
  const factors: [RootCause["category"], string, boolean][] = d ? [
    ["PROMPT_CHANGE", "prompt", d.promptChanged],
    ["MODEL_CHANGE", "model", !!d.model],
    ["MODEL_PARAMETER_CHANGE", "model settings", d.params.length > 0],
    ["TOOL_CHANGE", "tools", d.tools.added.length + d.tools.removed.length > 0 || d.toolSchemaChanged],
    ["POLICY_CHANGE", "business policy", !!d.policy],
    ["CONTEXT_CHANGE", "runtime context", d.context.length > 0],
  ] : [];
  const changed = factors.filter((f) => f[2]);
  const ruledOut = factors.filter((f) => !f[2]).map((f) => f[1]);
  const unknown = (basis: string): RootCause => ({ category: "UNKNOWN", status: "UNRESOLVED", basis, ruledOut });
  if (!x.badNow) return unknown("No wrong behaviour is recorded under the suspect version.");
  if (!d) return unknown("There is no earlier version to compare against.");
  if (!changed.length) return unknown("Nothing in the configuration changed, so look at tools, data or the runtime.");
  const [category, name] = changed[0];
  if (x.badBefore) {
    return { category, status: "CONTRADICTED", basis: `The ${name} changed, but the previous version behaved this way too.`, ruledOut };
  }
  if (changed.length > 1) {
    return { category, status: "POSSIBLE", basis: `Several things changed together (${changed.map((c) => c[1]).join(", ")}); any of them could be it.`, ruledOut };
  }
  return x.runsBefore
    ? { category, status: "SUPPORTED", basis: `Only the ${name} changed, and the previous version's ${x.runsBefore} run(s) did not behave this way.`, ruledOut }
    : { category, status: "POSSIBLE", basis: `Only the ${name} changed, but the previous version has no runs to compare with.`, ruledOut };
}
