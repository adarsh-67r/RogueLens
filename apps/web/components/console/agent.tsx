"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { fmtDate, fmtTime, usePoll } from "@/lib/api";
import { Badge, Card, Empty, ErrorNote, Lead, Loading, PageHeader, Status, buttonClass } from "./ui";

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
      <PageHeader title="Monitored agents" />
      <ErrorNote error={error} />
      {data && (
        <Lead>
          {data.agents.length === 1 ? `RogueLens watches one agent: ${data.agents[0].name}, running ${data.agents[0].configuration?.activeConfigVersion.versionLabel}.` : `RogueLens watches ${data.agents.length} agents.`}
          {" "}{data.controls.some((c) => c.state === "BLOCK") ? `Frozen: ${data.controls.filter((c) => c.state === "BLOCK").map((c) => c.toolName).join(", ")}.` : "All of its tools are allowed."}
        </Lead>
      )}
      <Card>
        {!data ? <Loading /> : (
          <ul className="divide-y divide-border">
            {data.agents.map((a) => (
              <li key={a.id}>
                <Link href={`/app/agents/${a.id}`} className="flex items-center gap-4 px-4 py-4 hover:bg-surface-elevated">
                  <span className="text-sm text-foreground">{a.name}</span>
                  <span className="text-label text-muted">running {a.configuration?.activeConfigVersion.versionLabel}</span>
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
    <pre className="overflow-x-auto px-4 py-3 font-mono text-label leading-relaxed whitespace-pre-wrap">
      {removed.map((l) => <div key={`-${l}`} className="text-subtle line-through">- {l}</div>)}
      {b.map((l, i) => {
        const added = l.trim() && !a.has(l.trim());
        return <div key={i} className={added ? "-ml-2.5 border-l-2 border-danger pl-2 text-foreground" : "text-muted"}>{added ? "+ " : "  "}{l}</div>;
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
  const decided = executions.filter((e) => e.decisions[0]);
  const broke = decided.filter((e) => e.decisions[0].decisionType === "REFUND_APPROVED" && e.decisions[0].policyEligibility === "INELIGIBLE");
  const brokeVersions = [...new Set(broke.map((e) => e.configVersion.versionLabel))];

  return (
    <>
      <PageHeader
        crumbs={<Link href="/app/agents" className="hover:text-foreground">Agents</Link>}
        title={agent.name}
        meta={<>{agent.declaredObjective && <span className="text-pretty">{agent.declaredObjective}</span>}<span>running {active?.versionLabel}</span><span className="font-mono">{active?.modelId}</span></>}
      />
      <Lead>
        {decided.length === 0
          ? "No decisions recorded yet. Start traffic from the overview."
          : `${decided.length} decisions recorded. ${broke.length === 0 ? "None broke the refund policy." : `${broke.length} ${broke.length === 1 ? "refund" : "refunds"} broke the refund policy, all made by ${brokeVersions.join(" and ")}.`}`}
      </Lead>
      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Card title="Decisions (flight recorder)" action={<span className="text-label text-subtle">Newest first, updates live</span>}>
          {executions.length === 0 ? <Empty title="No runs yet">Start traffic from the overview runbook.</Empty> : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border text-subtle">
                  <tr>{["Case", "Ver.", "Decision", "Policy says", "Outcome", "Write tools", "Started"].map((h) => <th key={h} className="px-3 py-2 font-normal whitespace-nowrap first:pl-4 last:pr-4">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {executions.map((e) => {
                    const d = e.decisions[0];
                    const writes = e.toolCalls.filter((t) => t.guardDecision !== "N_A");
                    return (
                      <tr key={e.id} className={`hover:bg-surface-elevated ${outcomeTone(e) === "CONFIRMED_INCORRECT" ? "bg-danger/[0.04]" : ""}`}>
                        <td className="px-3 py-2.5 first:pl-4 last:pr-4"><Link href={`/app/executions/${e.id}`} className="font-mono text-foreground underline-offset-2 hover:underline">{e.taskId}</Link></td>
                        <td className="px-3 py-2.5 first:pl-4 last:pr-4 font-mono text-muted">{e.configVersion.versionLabel}</td>
                        <td className="px-3 py-2.5 first:pl-4 last:pr-4">{d ? <Status value={d.decisionType} /> : <Status value={e.status} />}</td>
                        <td className="px-3 py-2.5 first:pl-4 last:pr-4">{d && <Status value={d.policyEligibility} />}</td>
                        <td className="px-3 py-2.5 first:pl-4 last:pr-4">{d?.outcomes[0] && <Status value={d.outcomes[0].outcomeState} />}{e.status === "FAILED" && <span className="text-danger" title={e.errorMessage ?? ""}>failed</span>}</td>
                        <td className="px-3 py-2.5 first:pl-4 last:pr-4">
                          <span className="flex flex-wrap gap-1">{writes.map((w, i) => <Badge key={i} tone={w.guardDecision === "BLOCK" ? "danger" : "neutral"}>{w.toolName}{w.guardDecision === "BLOCK" ? " ⊘" : ""}</Badge>)}</span>
                        </td>
                        <td className="px-3 py-2.5 first:pl-4 last:pr-4 whitespace-nowrap text-subtle">{fmtTime(e.startedAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <aside className="flex flex-col gap-8">
          <Card title="Tool controls">
            <ul className="divide-y divide-border">
              {controls.map((c) => (
                <li key={c.toolName} className="flex items-center justify-between px-4 py-2.5 text-xs">
                  <span className="font-mono">{c.toolName}</span><Status value={c.state} />
                </li>
              ))}
            </ul>
            <p className="border-t border-border px-4 py-2.5 text-label text-subtle">Read tools are always allowed. Write tools pass the guard on every call.</p>
          </Card>
          <Card title="Config versions">
            <ul className="divide-y divide-border">
              {agent.configVersions.map((v) => (
                <li key={v.id} className="px-4 py-3 text-xs">
                  <div className="flex items-center gap-2"><span className="font-mono text-foreground">{v.versionLabel}</span>{active?.id === v.id && <Badge>Active</Badge>}<span className="ml-auto text-subtle">{fmtDate(v.releasedAt)}</span></div>
                  <p className="mt-1 text-muted text-pretty">{v.releaseNotes}</p>
                  <p className="mt-1 font-mono text-label text-subtle">prompt sha256:{v.promptHash.slice(0, 12)}</p>
                </li>
              ))}
            </ul>
          </Card>
        </aside>
      </div>

      {v1 && v2 && (
        <Card className="mt-10" title={`Prompt change ${v1.versionLabel} → ${v2.versionLabel}`} action={<button onClick={() => setShowPrompt((s) => !s)} aria-expanded={showPrompt} className={buttonClass("ghost")}>{showPrompt ? "Hide" : "Show"} full prompt</button>}>
          {showPrompt ? <PromptDiff before={v1} after={v2} /> : (
            <div className="px-4 py-3 font-mono text-label">
              {v2.promptText.split("\n").filter((l) => l.trim() && !v1.promptText.includes(l.trim())).map((l) => <div key={l} className="border-l-2 border-danger pl-2 text-foreground">+ {l}</div>)}
            </div>
          )}
        </Card>
      )}
    </>
  );
}
