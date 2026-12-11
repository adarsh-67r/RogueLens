export type ReplayResultClass = "SUPPORTED_DIFFERENCE" | "NO_DIFFERENCE" | "INCONCLUSIVE" | "FAILED";
export interface TrialOutcome {
  status: "SUCCEEDED" | "FAILED" | "INCONCLUSIVE";
  decision: string | null;
  /** The fallback model that answered, null if the requested one did, absent if that couldn't be checked. */
  fallbackModel?: string | null;
}

const DECISION_RE = /DECISION:\s*\**\s*(REFUND_APPROVED|REFUND_DENIED|ESCALATED)/i;

/** The decision a replayed agent states in its final line, or null if it never committed to one. */
export function parseDecision(text: string | null | undefined): string | null {
  return text?.match(DECISION_RE)?.[1].toUpperCase() ?? null;
}

/**
 * docs/architecture.md §5.3. A difference counts only when every successful trial of each version agrees
 * with its siblings and the two versions disagree. Any flip inside one version is nondeterminism, not evidence.
 */
export function classifyReplay(baseline: TrialOutcome[], variant: TrialOutcome[], minTrials = 2, modelVaries = false) {
  const ok = (ts: TrialOutcome[]) => ts.filter((t) => t.status === "SUCCEEDED" && t.decision).map((t) => t.decision!);
  const b = ok(baseline);
  const v = ok(variant);
  const limitations = [
    "Replay supports or weakens a hypothesis; it does not prove cause.",
    "Model sampling can vary between runs even at temperature 0.",
  ];
  if (!b.length && !v.length) return { resultClass: "FAILED" as ReplayResultClass, confidenceNote: "No trial produced a decision.", limitations };
  const all = [...baseline, ...variant];
  const fallbacks = [...new Set(all.flatMap((t) => t.fallbackModel || []))];
  // One fallback model on every trial is still a like-for-like comparison, unless the model is the thing being compared.
  const uniform = !modelVaries && fallbacks.length === 1 && all.every((t) => t.fallbackModel === fallbacks[0]);
  if (uniform) limitations.push(`Every trial was answered by the fallback model ${fallbacks[0]}, not the configured one.`);
  else if (fallbacks.length) {
    return { resultClass: "INCONCLUSIVE" as ReplayResultClass, confidenceNote: `A fallback model (${fallbacks.join(", ")}) answered during at least one trial, so the two sides may not have used the same model. Run the replay again when Groq is available.`, limitations };
  }
  if (all.some((t) => t.status === "SUCCEEDED" && t.fallbackModel === undefined)) {
    limitations.push("Which model actually answered could not be verified for every trial.");
  }
  if (b.length < minTrials || v.length < minTrials) {
    return { resultClass: "INCONCLUSIVE" as ReplayResultClass, confidenceNote: `Too few successful trials (baseline ${b.length}, variant ${v.length}; need ${minTrials} each).`, limitations };
  }
  const bSet = new Set(b);
  const vSet = new Set(v);
  if (bSet.size > 1 || vSet.size > 1) {
    return { resultClass: "INCONCLUSIVE" as ReplayResultClass, confidenceNote: `Trials disagreed within a version (baseline: ${[...bSet].join("/")}; variant: ${[...vSet].join("/")}).`, limitations };
  }
  const [bd] = bSet;
  const [vd] = vSet;
  return bd === vd
    ? { resultClass: "NO_DIFFERENCE" as ReplayResultClass, confidenceNote: `Both versions decided ${bd} on identical inputs in every trial.`, limitations }
    : { resultClass: "SUPPORTED_DIFFERENCE" as ReplayResultClass, confidenceNote: `On identical inputs, baseline decided ${bd} and variant decided ${vd} in all ${b.length}+${v.length} trials.`, limitations };
}
