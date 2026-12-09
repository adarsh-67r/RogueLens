"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { fmtDate, short, usePoll } from "@/lib/api";
import { Badge, Card, ErrorNote, Loading, PageHeader, Ref, Status } from "./ui";

type Run = {
  id: string; configVersionId: string; trialNumber: number; status: string; durationMs: number | null; errorMessage: string | null;
  inputSnapshotHash: string; fixtureBundleHash: string; modelId: string;
  structuredDecisionJson: { decision: string | null; toolsCalled: string[]; calledPolicyCheck: boolean; finalMessage: string | null } | null;
};
type Data = {
  replay: {
    id: string; incidentId: string; resultClass: string | null; confidenceNote: string | null; limitations: string[]; interventionSummary: string;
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
      {runs.length === 0 ? <p className="px-4 py-6 text-xs text-subtle">No trials yet.</p> : (
        <ol className="divide-y divide-border">
          {runs.map((r) => {
            const d = r.structuredDecisionJson;
            return (
              <li key={r.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] text-subtle">trial {r.trialNumber}</span>
                  {d?.decision ? <Status value={d.decision} /> : <Status value={r.status} />}
                  {d && <Badge tone={d.calledPolicyCheck ? "success" : "danger"}>{d.calledPolicyCheck ? "checked policy" : "skipped policy check"}</Badge>}
                  <span className="ml-auto font-mono text-[11px] text-subtle tabular-nums">{r.durationMs != null ? `${(r.durationMs / 1000).toFixed(1)}s` : ""}</span>
                </div>
                {d && d.toolsCalled.length > 0 && <p className="mt-1.5 font-mono text-[11px] text-muted">{d.toolsCalled.join(" → ")}</p>}
                {d?.finalMessage && <p className="mt-1 line-clamp-2 text-xs text-muted">{d.finalMessage}</p>}
                {r.errorMessage && <p className="mt-1 text-xs text-danger">{r.errorMessage}</p>}
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

export function ReplayView() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = usePoll<Data>(`/api/replays/${id}`, 3000);
  if (!data) return error ? <ErrorNote error={error} /> : <Loading />;

  const { replay, versions, context, source, running } = data;
  const label = (vid: string) => versions.find((v) => v.id === vid)?.versionLabel ?? short(vid);
  const runsFor = (vid: string) => replay.runs.filter((r) => r.configVersionId === vid);
  const sameInputs = replay.runs.length > 0 && new Set(replay.runs.map((r) => r.inputSnapshotHash)).size === 1;
  const sameFixtures = replay.runs.length > 0 && new Set(replay.runs.map((r) => r.fixtureBundleHash)).size === 1;

  return (
    <>
      <PageHeader
        eyebrow={<><Link href={`/app/incidents/${replay.incidentId}`} className="hover:text-foreground">Incident</Link> / Replay</>}
        title={<span className="flex flex-wrap items-center gap-3">Counterfactual replay {running ? <Status value="RUNNING" /> : <Status value={replay.resultClass} />}</span>}
        meta={<>
          <span>{replay.interventionSummary}</span>
          <span>·</span><span>{fmtDate(replay.createdAt)}</span>
          {source && <><span>·</span><span>source <Ref href={`/app/executions/${source.id}`}>{source.taskId}</Ref>{source.decisions[0] && <> originally <span className="font-mono text-foreground">{source.decisions[0].decisionType}</span></>}</span></>}
        </>}
      />

      <div className="mb-6 rounded-lg border border-border bg-surface px-4 py-3">
        <p className="text-sm text-foreground">
          {running ? `Running trials: ${replay.runs.length} done. Each one is a full agent turn on Groq, roughly 10–40 s.` : replay.confidenceNote}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Badge tone={sameInputs ? "success" : "warning"}>{sameInputs ? "identical inputs" : "inputs not yet compared"} {context && `· ${context.snapshotHash.slice(0, 10)}`}</Badge>
          <Badge tone={sameFixtures ? "success" : "warning"}>{sameFixtures ? "identical tool answers" : "tool answers not yet compared"}</Badge>
          <Badge tone="success">write tools absent</Badge>
          {context && !context.isComplete && <Badge tone="warning">snapshot incomplete: {context.missingFields.join(", ")}</Badge>}
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Side role="Baseline" label={label(replay.baselineConfigVersionId)} runs={runsFor(replay.baselineConfigVersionId)} />
        <Side role="Suspect" label={label(replay.variantConfigVersionId)} runs={runsFor(replay.variantConfigVersionId)} />
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <Card title="What this does and doesn’t show">
          <ul className="flex list-disc flex-col gap-1 py-3 pr-4 pl-8 text-xs text-muted">
            {(replay.limitations.length ? replay.limitations : ["Replay supports or weakens a hypothesis; it does not prove cause."]).map((l) => <li key={l}>{l}</li>)}
          </ul>
        </Card>
        {context && (
          <Card title="Captured decision input" action={<span className="text-[11px] text-subtle">frozen {fmtDate(context.capturedAt)}</span>}>
            <pre className="max-h-48 overflow-auto px-4 py-3 font-mono text-[11px] whitespace-pre-wrap text-muted">{context.taskInputSnapshot}</pre>
          </Card>
        )}
      </div>
    </>
  );
}
