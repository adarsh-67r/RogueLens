/** Structured difference between two agent configuration versions. Pure; used by the configuration specialist. */

export type DiffLine = { op: "same" | "add" | "remove"; text: string };
export type FieldChange = { key: string; before: unknown; after: unknown };

export interface ConfigSnapshot {
  versionLabel: string;
  promptText: string;
  modelProvider: string;
  modelId: string;
  modelParamsJson: unknown;
  toolAllowlist: string[];
  toolSchemaHash: string;
  businessPolicyId: string;
  businessPolicyLabel?: string;
  contextConfigJson: unknown;
}

export interface ConfigDiff {
  prompt: DiffLine[];
  promptChanged: boolean;
  model: FieldChange | null;
  params: FieldChange[];
  context: FieldChange[];
  tools: { added: string[]; removed: string[] };
  toolSchemaChanged: boolean;
  policy: FieldChange | null;
}

/** Ordered line diff (longest common subsequence). Keeps order, duplicates and moved lines, unlike a set compare. */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before.split("\n");
  const b = after.split("\n");
  const lcs = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      lcs[i][j] = a[i].trim() === b[j].trim() ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i].trim() === b[j].trim()) { out.push({ op: "same", text: b[j] }); i++; j++; }
    else if (j < b.length && (i === a.length || lcs[i][j + 1] >= lcs[i + 1][j])) out.push({ op: "add", text: b[j++] });
    else out.push({ op: "remove", text: a[i++] });
  }
  return out.filter((l) => l.op === "same" || l.text.trim());
}

/** Top-level keys whose values differ (compared as JSON). */
function changedKeys(before: unknown, after: unknown): FieldChange[] {
  const b = (before ?? {}) as Record<string, unknown>;
  const a = (after ?? {}) as Record<string, unknown>;
  return [...new Set([...Object.keys(b), ...Object.keys(a)])].sort()
    .filter((k) => JSON.stringify(b[k]) !== JSON.stringify(a[k]))
    .map((key) => ({ key, before: b[key], after: a[key] }));
}

export function diffConfigVersions(before: ConfigSnapshot, after: ConfigSnapshot): ConfigDiff {
  const prompt = diffLines(before.promptText, after.promptText);
  const beforeModel = `${before.modelProvider}/${before.modelId}`;
  const afterModel = `${after.modelProvider}/${after.modelId}`;
  return {
    prompt,
    promptChanged: prompt.some((l) => l.op !== "same"),
    model: beforeModel === afterModel ? null : { key: "model", before: beforeModel, after: afterModel },
    params: changedKeys(before.modelParamsJson, after.modelParamsJson),
    context: changedKeys(before.contextConfigJson, after.contextConfigJson),
    tools: {
      added: after.toolAllowlist.filter((t) => !before.toolAllowlist.includes(t)),
      removed: before.toolAllowlist.filter((t) => !after.toolAllowlist.includes(t)),
    },
    toolSchemaChanged: before.toolSchemaHash !== after.toolSchemaHash,
    policy: before.businessPolicyId === after.businessPolicyId ? null : {
      key: "businessPolicy", before: before.businessPolicyLabel ?? before.businessPolicyId, after: after.businessPolicyLabel ?? after.businessPolicyId,
    },
  };
}
