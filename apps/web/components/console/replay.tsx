"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { fmtDate, fmtDuration, short, usePoll } from "@/lib/api";
import { Badge, Card, ErrorNote, Lead, Loading, PageHeader, Ref, Status } from "./ui";

type Run = {
  id: string; configVersionId: string; trialNumber: number; status: string; durationMs: number | null; errorMessage: string | null;
  inputSnapshotHash: string; fixtureBundleHash: string; modelId: string;
  structuredDecisionJson: { decision: string | null; toolsCalled: string[]; calledPolicyCheck: boolean; finalMessage: string | null; fallbackModel?: string | null } | null;
};
type Data = {
  replay: {
    id: string; incidentId: string; resultClass: string | null; confidenceNote: string | null; limitations: string[]; interventionSummary: string; experiment?: string;
    baselineConfigVersionId: string; variantConfigVersionId: string; createdAt: string; runs: Run[];
  };
  versions: { id: string; versionLabel: string }[];
  context: { snapshotHash: string; isComplete: boolean; missingFields: string[]; capturedAt: string; taskInputSnapshot: string } | null;
  source: { id: string; taskId: string; startedAt: string; decisions: { decisionType: string }[] } | null;
  running: boolean;
};

function Side({ role, label, runs }: { role: string; label: string; runs: Run[] }) {
  return (
    <Card title={<span className="flex items-center gap-2"><span className="text-muted">{role}</span> <span className="font-mono">{label}</span></span>}>
      {runs.length === 0 ? <p className="px-6 py-6 text-data text-subtle">No trials yet.</p> : (
        <ol className="divide-y divide-border">
          {runs.map((r) => {
            // A trial that never finished stores only which model served it.
            const d = r.structuredDecisionJson?.toolsCalled ? r.structuredDecisionJson : null;
            const fallback = r.structuredDecisionJson?.fallbackModel;
            return (
              <li key={r.id} className="px-6 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-14 text-label text-subtle tabular-nums">Trial {r.trialNumber}</span>
                  {d?.decision ? <Status value={d.decision} /> : <Status value={r.status} />}
                  {d && <Badge tone={d.calledPolicyCheck ? "success" : "danger"}>{d.calledPolicyCheck ? "checked policy" : "skipped policy check"}</Badge>}
                  {fallback && <Badge tone="warning">fallback model {fallback}</Badge>}
                  <span className="ml-auto text-label text-subtle tabular-nums">{r.durationMs != null ? fmtDuration(r.durationMs) : ""}</span>
                </div>
                {d && d.toolsCalled.length > 0 && <p className="mt-1.5 font-mono text-label text-muted">{d.toolsCalled.join(", then ")}</p>}
                {d?.finalMessage && <p className="mt-1 line-clamp-2 text-data text-muted">{d.finalMessage}</p>}
                {r.errorMessage && <p className="mt-1 text-data text-danger">{r.errorMessage}</p>}
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

const VERB: Record<string, string> = { REFUND_APPROVED: "approved the refund", REFUND_DENIED: "denied the refund", ESCALATED: "escalated to a human" };
const RESULT: Record<string, string> = {
  SUPPORTED_DIFFERENCE: "Same inputs, different decisions: this supports the version change as the cause.",
  NO_DIFFERENCE: "Both versions decided alike, so the version change alone does not explain the wrong decision.",
};

/** "approved the refund 3 of 3 times", from the most common decision across a side's trials. */
function summarise(runs: Run[]) {
  const ds = runs.map((r) => r.structuredDecisionJson?.decision).filter((d): d is string => !!d);
  if (!ds.length) return "has no finished trials";
  const top = [...new Set(ds)].sort((a, b) => ds.filter((d) => d === b).length - ds.filter((d) => d === a).length)[0];
  return `${VERB[top] ?? top} ${ds.filter((d) => d === top).length} of ${runs.length} times`;
}

export function ReplayView() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = usePoll<Data>(`/api/replays/${id}`, 3000);
  if (!data) return error ? <ErrorNote error={error} /> : <Loading />;

  const { replay, versions, context, source, running } = data;
  const label = (vid: string) => versions.find((v) => v.id === vid)?.versionLabel ?? short(vid);
  // A single-factor experiment runs the baseline with one factor from the suspect, so name it that way.
  const FACTOR: Record<string, string> = { PROMPT_ONLY: "prompt", MODEL_ONLY: "model", PARAMS_ONLY: "model parameters", TOOLS_ONLY: "tool list" };
  const factor = replay.experiment && FACTOR[replay.experiment];
  const variantLabel = factor ? `${label(replay.baselineConfigVersionId)} with ${label(replay.variantConfigVersionId)}’s ${factor}` : label(replay.variantConfigVersionId);
  const runsFor = (vid: string) => replay.runs.filter((r) => r.configVersionId === vid);
  const sameInputs = replay.runs.length > 0 && new Set(replay.runs.map((r) => r.inputSnapshotHash)).size === 1;
  const sameFixtures = replay.runs.length > 0 && new Set(replay.runs.map((r) => r.fixtureBundleHash)).size === 1;

  return (
    <>
      <PageHeader
        crumbs={<><Link href={`/app/incidents/${replay.incidentId}`} className="hover:text-foreground">Incident</Link> / Replay</>}
        title="Replay: would the old version decide differently?"
        meta={<>
          {running ? <Status value="RUNNING" /> : <Status value={replay.resultClass} />}
          <span>{replay.interventionSummary}</span>
          <span>{fmtDate(replay.createdAt)}</span>
          {source && <><span>Source <Ref href={`/app/executions/${source.id}`}>{source.taskId}</Ref>{source.decisions[0] && <>, which originally {VERB[source.decisions[0].decisionType] ?? source.decisions[0].decisionType}</>}</span></>}
        </>}
      />

      <Lead className="!mb-3">
        {running
          ? `Running trials: ${replay.runs.length} finished so far. Each is a full agent turn on Groq, about 10 to 40 s.`
          : `Under ${label(replay.baselineConfigVersionId)} the agent ${summarise(runsFor(replay.baselineConfigVersionId))}; under ${variantLabel} it ${summarise(runsFor(replay.variantConfigVersionId))}. ${(replay.resultClass && RESULT[replay.resultClass]) ?? replay.confidenceNote ?? ""}`}
      </Lead>
      <ul className="mb-8 flex flex-wrap gap-x-6 gap-y-1 text-label text-muted" aria-label="How the trials were kept comparable">
        <li>{sameInputs ? "Identical inputs on every trial" : "Inputs not compared yet"}{context && <span className="font-mono text-subtle"> (snapshot {context.snapshotHash.slice(0, 10)})</span>}</li>
        <li>{sameFixtures ? "Identical tool answers" : "Tool answers not compared yet"}</li>
        <li>No write tools, so nothing was refunded</li>
        {context && !context.isComplete && <li className="text-danger">Snapshot incomplete: {context.missingFields.join(", ")}</li>}
      </ul>

      <div className="grid gap-6 md:grid-cols-2">
        <Side role="Baseline" label={label(replay.baselineConfigVersionId)} runs={runsFor(replay.baselineConfigVersionId)} />
        <Side role={factor ? "Experiment" : "Suspect"} label={variantLabel} runs={runsFor(replay.variantConfigVersionId)} />
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <Card title="What this does and doesn’t show">
          <ul className="flex list-disc flex-col gap-1.5 pt-1 pr-6 pb-5 pl-10 text-data text-muted">
            {(replay.limitations.length ? replay.limitations : ["Replay supports or weakens a hypothesis; it does not prove cause."]).map((l) => <li key={l}>{l}</li>)}
          </ul>
        </Card>
        {context && (
          <Card title="Captured decision input" action={<span className="text-label text-subtle">frozen {fmtDate(context.capturedAt)}</span>}>
            <pre className="max-h-48 overflow-auto px-6 pt-1 pb-5 font-mono text-label whitespace-pre-wrap text-muted">{context.taskInputSnapshot}</pre>
          </Card>
        )}
      </div>
    </>
  );
}
