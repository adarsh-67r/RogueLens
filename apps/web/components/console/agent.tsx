"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { fmtDate, fmtTime, usePoll } from "@/lib/api";
import { Badge, Card, Empty, ErrorNote, Loading, PageHeader, Status } from "./ui";

type Version = { id: string; versionLabel: string; versionNumber: number; promptText: string; promptHash: string; modelId: string; releaseNotes: string; releasedAt: string; toolAllowlist: string[] };
type Exec = {
  id: string; taskId: string; status: string; startedAt: string; errorMessage: string | null; configVersion: { versionLabel: string };
  decisions: { decisionType: string; policyEligibility: string; outcomes: { outcomeState: string }[] }[];
  toolCalls: { toolName: string; guardDecision: string }[];
};
type Data = {
  agent: { id: string; name: string; declaredObjective: string; configuration: { activeConfigVersion: Version } | null; configVersions: Version[] };
  controls: { toolName: string; state: string; version: number }[];
  executions: Exec[];
};

export function AgentsView() {
  const { data, error } = usePoll<{ agents: { id: string; name: string; configuration: { activeConfigVersion: { versionLabel: string } } | null }[]; controls: { toolName: string; state: string }[] }>("/api/overview", 5000);
  return (
    <>
      <PageHeader eyebrow="Agents" title="Monitored agents" />
      <ErrorNote error={error} />
      <Card>
        {!data ? <Loading /> : (
          <ul className="divide-y divide-border">
            {data.agents.map((a) => (
              <li key={a.id}>
                <Link href={`/app/agents/${a.id}`} className="flex items-center gap-4 px-4 py-4 hover:bg-surface-elevated">
                  <span className="text-sm text-foreground">{a.name}</span>
                  <Badge tone="accent">{a.configuration?.activeConfigVersion.versionLabel}</Badge>
                  <span className="ml-auto flex gap-3 text-xs">{data.controls.map((c) => <span key={c.toolName} className="flex items-center gap-1.5 font-mono text-muted">{c.toolName}<Status value={c.state} /></span>)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

/** Line diff between two prompts (prompts here are short, one rule per line). */
function PromptDiff({ before, after }: { before: Version; after: Version }) {
  const a = new Set(before.promptText.split("\n").map((l) => l.trim()));
  const b = after.promptText.split("\n");
  const removed = before.promptText.split("\n").filter((l) => !new Set(b.map((x) => x.trim())).has(l.trim()) && l.trim());
  return (
    <pre className="overflow-x-auto px-4 py-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap">
      {removed.map((l) => <div key={`-${l}`} className="-mx-2 rounded bg-danger/10 px-2 text-danger">- {l}</div>)}
      {b.map((l, i) => {
        const added = l.trim() && !a.has(l.trim());
        return <div key={i} className={added ? "-mx-2 rounded bg-success/10 px-2 text-success" : "text-muted"}>{added ? "+ " : "  "}{l}</div>;
      })}
    </pre>
  );
}

const outcomeTone = (e: Exec) => e.decisions[0]?.outcomes[0]?.outcomeState;

export function AgentView() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = usePoll<Data>(`/api/agents/${id}`, 3000);
  const [showPrompt, setShowPrompt] = useState(false);
  if (!data) return error ? <ErrorNote error={error} /> : <Loading />;
  const { agent, controls, executions } = data;
  const active = agent.configuration?.activeConfigVersion;
  const [v1, v2] = agent.configVersions;

  return (
    <>
      <PageHeader
        eyebrow={<Link href="/app/agents" className="hover:text-foreground">Agents</Link>}
        title={agent.name}
        meta={<><span className="text-pretty">{agent.declaredObjective}</span><Badge tone="accent">active {active?.versionLabel}</Badge><span className="font-mono">{active?.modelId}</span></>}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Card title="Decisions (flight recorder)" action={<span className="text-[11px] text-subtle">newest first · live</span>}>
          {executions.length === 0 ? <Empty title="No runs yet">Start traffic from the overview runbook.</Empty> : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border text-subtle">
                  <tr>{["Case", "Ver.", "Decision", "Policy says", "Outcome", "Write tools", "Started"].map((h) => <th key={h} className="px-3 py-2 font-normal whitespace-nowrap">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {executions.map((e) => {
                    const d = e.decisions[0];
                    const writes = e.toolCalls.filter((t) => t.guardDecision !== "N_A");
                    return (
                      <tr key={e.id} className={`hover:bg-surface-elevated ${outcomeTone(e) === "CONFIRMED_INCORRECT" ? "bg-danger/[0.04]" : ""}`}>
                        <td className="px-3 py-2.5"><Link href={`/app/executions/${e.id}`} className="font-mono text-accent hover:underline">{e.taskId}</Link></td>
                        <td className="px-3 py-2.5 font-mono text-muted">{e.configVersion.versionLabel}</td>
                        <td className="px-3 py-2.5">{d ? <Status value={d.decisionType} /> : <Status value={e.status} />}</td>
                        <td className="px-3 py-2.5">{d && <Status value={d.policyEligibility} />}</td>
                        <td className="px-3 py-2.5">{d?.outcomes[0] && <Status value={d.outcomes[0].outcomeState} />}{e.status === "FAILED" && <span className="text-danger" title={e.errorMessage ?? ""}>failed</span>}</td>
                        <td className="px-3 py-2.5">
                          <span className="flex flex-wrap gap-1">{writes.map((w, i) => <Badge key={i} tone={w.guardDecision === "BLOCK" ? "danger" : "neutral"}>{w.toolName}{w.guardDecision === "BLOCK" ? " ⊘" : ""}</Badge>)}</span>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-subtle">{fmtTime(e.startedAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <aside className="flex flex-col gap-6">
          <Card title="Tool controls">
            <ul className="divide-y divide-border">
              {controls.map((c) => (
                <li key={c.toolName} className="flex items-center justify-between px-4 py-2.5 text-xs">
                  <span className="font-mono">{c.toolName}</span><Status value={c.state} />
                </li>
              ))}
            </ul>
            <p className="border-t border-border px-4 py-2.5 text-[11px] text-subtle">Read tools are always allowed. Write tools pass the guard on every call.</p>
          </Card>
          <Card title="Config versions">
            <ul className="divide-y divide-border">
              {agent.configVersions.map((v) => (
                <li key={v.id} className="px-4 py-3 text-xs">
                  <div className="flex items-center gap-2"><span className="font-mono text-foreground">{v.versionLabel}</span>{active?.id === v.id && <Badge tone="accent">active</Badge>}<span className="ml-auto text-subtle">{fmtDate(v.releasedAt)}</span></div>
                  <p className="mt-1 text-muted text-pretty">{v.releaseNotes}</p>
                  <p className="mt-1 font-mono text-[11px] text-subtle">prompt sha256:{v.promptHash.slice(0, 12)}</p>
                </li>
              ))}
            </ul>
          </Card>
        </aside>
      </div>

      {v1 && v2 && (
        <Card className="mt-6" title={`Prompt change ${v1.versionLabel} → ${v2.versionLabel}`} action={<button onClick={() => setShowPrompt((s) => !s)} className="text-xs text-muted hover:text-foreground">{showPrompt ? "Hide" : "Show"} full prompt</button>}>
          {showPrompt ? <PromptDiff before={v1} after={v2} /> : (
            <div className="px-4 py-3 font-mono text-[11.5px]">
              {v2.promptText.split("\n").filter((l) => l.trim() && !v1.promptText.includes(l.trim())).map((l) => <div key={l} className="rounded bg-success/10 px-2 py-0.5 text-success">+ {l}</div>)}
            </div>
          )}
        </Card>
      )}
    </>
  );
}
