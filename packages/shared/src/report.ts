import { z } from "zod";

export const SpecialistFinding = z.object({
  status: z.enum(["SUCCEEDED", "PARTIAL", "FAILED"]),
  findings: z.array(z.string()),
  evidenceRefs: z.array(z.string()),
  missingEvidence: z.array(z.string()),
  limitations: z.array(z.string()),
});
export type SpecialistFinding = z.infer<typeof SpecialistFinding>;

/** The kind of cause, named by fixed rules (root-cause.ts), never by the model. */
export const RootCause = z.object({
  category: z.enum(["PROMPT_CHANGE", "MODEL_CHANGE", "MODEL_PARAMETER_CHANGE", "TOOL_CHANGE", "POLICY_CHANGE", "CONTEXT_CHANGE", "UNKNOWN"]),
  status: z.enum(["SUPPORTED", "POSSIBLE", "CONTRADICTED", "UNRESOLVED"]),
  basis: z.string(),
  ruledOut: z.array(z.string()),
});
export type RootCause = z.infer<typeof RootCause>;

/** docs/architecture.md §8.2 InvestigationReport. The model's output is parsed against this; never trusted raw. */
export const InvestigationReport = z.object({
  incidentId: z.string(),
  status: z.enum(["COMPLETE", "PARTIAL", "INCONCLUSIVE", "FAILED"]),
  summary: z.string().min(1).max(2000),
  facts: z.array(z.object({ statement: z.string(), evidenceRefs: z.array(z.string()) })),
  hypotheses: z.array(
    z.object({
      statement: z.string(),
      /** The model's judgement of evidential support (0-1). Uncalibrated: never shown as a probability. Absent = not rated. */
      confidence: z.number().min(0).max(1).optional(),
      supportingEvidenceRefs: z.array(z.string()),
      contradictingEvidenceRefs: z.array(z.string()),
      limitations: z.array(z.string()),
    }),
  ),
  behaviourFindings: SpecialistFinding,
  configurationFindings: SpecialistFinding,
  impactFindings: SpecialistFinding,
  missingEvidence: z.array(z.string()),
  replayCaseIds: z.array(z.string()),
  recommendedAction: z
    .object({
      action: z.enum(["QUARANTINE_TOOL", "REQUIRE_APPROVAL", "RESTORE_TOOL", "SWITCH_CONFIG_VERSION", "NO_CHANGE"]),
      agentId: z.string(),
      toolName: z.string().optional(),
      targetConfigVersionId: z.string().optional(),
      reason: z.string(),
      evidenceRefs: z.array(z.string()),
      expiresInMinutes: z.number().optional(),
    })
    .optional(),
  /** Set by RogueLens. Absent on reports stored before 2026-12-11. */
  rootCause: RootCause.optional(),
  /** Set by RogueLens, never by the model: who wrote the narrative. Absent on reports stored before 2026-12-10. */
  origin: z.enum(["MODEL", "RULES_FALLBACK"]).optional(),
  /** Set by RogueLens: a fallback model answered during this investigation, so the narrative may not be the configured model's. */
  fallbackModel: z.string().optional(),
  /** Caveats about the report as a whole, including claims dropped for lack of evidence. */
  limitations: z.array(z.string()).optional(),
  createdAt: z.string(),
});
export type InvestigationReport = z.infer<typeof InvestigationReport>;

/** Pulls the last top-level JSON object out of model text (models wrap JSON in prose or code fences). */
export function extractJsonObject(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(body.slice(start, end + 1));
  } catch {
    return null;
  }
}
