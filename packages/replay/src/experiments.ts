import { diffConfigVersions, type ConfigSnapshot } from "@rogue-agent/shared";

/**
 * A replay compares the baseline with a variant. VERSION_SWAP runs the whole suspect version; the others run the
 * baseline with exactly one factor taken from the suspect, to isolate which change matters.
 */
export const EXPERIMENTS = ["VERSION_SWAP", "PROMPT_ONLY", "MODEL_ONLY", "PARAMS_ONLY", "TOOLS_ONLY"] as const;
export type Experiment = (typeof EXPERIMENTS)[number];

const FACTOR: Record<Exclude<Experiment, "VERSION_SWAP">, string> = {
  PROMPT_ONLY: "prompt", MODEL_ONLY: "model", PARAMS_ONLY: "model parameters", TOOLS_ONLY: "tool list",
};

/** Experiments that test a factor which actually differs; testing an unchanged factor would be an empty replay. */
export function availableExperiments(baseline: ConfigSnapshot, suspect: ConfigSnapshot): Experiment[] {
  const d = diffConfigVersions(baseline, suspect);
  const out: Experiment[] = ["VERSION_SWAP"];
  if (d.promptChanged) out.push("PROMPT_ONLY");
  if (d.model) out.push("MODEL_ONLY");
  if (d.params.length) out.push("PARAMS_ONLY");
  if (d.tools.added.length || d.tools.removed.length) out.push("TOOLS_ONLY");
  return out;
}

export function variantSpec<T extends ConfigSnapshot>(baseline: T, suspect: T, experiment: Experiment): T {
  if (experiment === "VERSION_SWAP") return suspect;
  const label = `${baseline.versionLabel} with ${suspect.versionLabel}'s ${FACTOR[experiment]}`;
  switch (experiment) {
    case "PROMPT_ONLY": return { ...baseline, versionLabel: label, promptText: suspect.promptText };
    case "MODEL_ONLY": return { ...baseline, versionLabel: label, modelProvider: suspect.modelProvider, modelId: suspect.modelId };
    case "PARAMS_ONLY": return { ...baseline, versionLabel: label, modelParamsJson: suspect.modelParamsJson };
    case "TOOLS_ONLY": return { ...baseline, versionLabel: label, toolAllowlist: suspect.toolAllowlist };
  }
}

export function describeExperiment(experiment: Experiment, baselineLabel: string, suspectLabel: string) {
  return experiment === "VERSION_SWAP"
    ? `Same captured inputs, prompt swapped: ${baselineLabel} (baseline) vs ${suspectLabel} (variant).`
    : `Same captured inputs: ${baselineLabel} vs ${baselineLabel} with only ${suspectLabel}'s ${FACTOR[experiment]}.`;
}

/** What no replay can change: both answers are frozen or absent in the snapshot. */
export const REPLAY_FIXED_FACTORS =
  "Policy version and context settings are not replayed: the policy answer is frozen in the snapshot and context config is not applied.";
