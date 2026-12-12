"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { fmtDate, fmtTime, usePoll } from "@/lib/api";
import { State, type FleetAgent } from "./fleet";
import { Badge, Card, Empty, ErrorNote, Lead, Loading, PageHeader, Stat, Stats, Status, Tabs, buttonClass, tabPanel } from "./ui";

type Version = { id: string; versionLabel: string; versionNumber: number; promptText: string; promptHash: string; modelId: string; releaseNotes: string; releasedAt: string; toolAllowlist: string[] };
type Exec = {
  id: string; taskId: string; status: string; startedAt: string; errorMessage: string | null; configVersion: { versionLabel: string };
  decisions: { decisionType: string; policyEligibility: string; outcomes: { outcomeState: string }[] }[];
  toolCalls: { toolName: string; guardDecision: string }[];
};
type Data = {
  agent: { id: string; name: string; purpose: string; configuration: { activeConfigVersion: Version } | null; configVersions: Version[] };
  controls: { toolName: string; state: string; version: number }[];
  executions: Exec[];
  live: boolean;
  connected?: boolean;
};

export function AgentsView() {
  const { data, error } = usePoll<{ fleet: FleetAgent[] }>("/api/overview", 5000);
  const needs = data?.fleet.filter((a) => a.openIncident || a.frozenTools.length) ?? [];
  return (
    <>
      <PageHeader title="Agents" />
      <ErrorNote error={error} />
      {!data ? <Loading /> : (
        <>
          <Lead>
            RogueLens watches {data.fleet.length} agents. {needs.length ? `${needs.map((a) => a.name).join(" and ")} ${needs.length === 1 ? "needs" : "need"} you.` : "None needs you right now."}
          </Lead>
          <ul className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {data.fleet.map((a) => {
              const incident = a.openIncident ?? a.lastResolved;
              return (
                <li key={a.id} className="flex flex-col rounded-2xl border border-border bg-surface/70 p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_28px_56px_-32px_rgba(0,0,0,0.8)] backdrop-blur-xl transition-colors hover:border-white/[0.16]">
                  <Link href={`/app/agents/${a.id}`} className="text-title font-medium hover:underline">{a.name}</Link>
                  <p className="text-label text-subtle">{a.live ? "Live on TrueForge" : a.connected ? "Reports over the telemetry API" : "Recorded history (synthetic)"}</p>
                  <div className="mt-4"><State a={a} /></div>
                  <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-border pt-4">
                    {[
                      { k: "Version", v: a.version ?? "none" },
                      { k: "Decisions, 7 days", v: a.decisions7d },
                      { k: "Broke policy", v: a.policyBreaks7d, bad: a.policyBreaks7d > 0 },
                    ].map((x) => (
                      <div key={x.k} className="flex flex-col-reverse justify-end gap-1">
                        <dt className="text-label text-subtle">{x.k}</dt>
                        <dd className={`text-title font-medium tabular-nums ${x.bad ? "text-danger" : ""}`}>{x.v}</dd>
                      </div>
                    ))}
                  </dl>
                  {incident && <Link href={`/app/incidents/${incident.id}`} className={`mt-5 self-start ${buttonClass("secondary")}`}>{a.openIncident ? "Open incident" : "See last incident"}</Link>}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}

/** Line diff between two prompts (prompts here are short, one rule per line). */
function PromptDiff({ before, after }: { before: Version; after: Version }) {
  const a = new Set(before.promptText.split("\n").map((l) => l.trim()));
  const b = after.promptText.split("\n");
  const removed = before.promptText.split("\n").filter((l) => !new Set(b.map((x) => x.trim())).has(l.trim()) && l.trim());
  return (
    <pre className="overflow-x-auto px-6 py-4 font-mono text-label leading-relaxed whitespace-pre-wrap">
      {removed.map((l) => <div key={`-${l}`} className="text-subtle line-through">- {l}</div>)}
      {b.map((l, i) => {
        const added = l.trim() && !a.has(l.trim());
        return <div key={i} className={added ? "-ml-2.5 border-l-2 border-danger pl-2 text-foreground" : "text-muted"}>{added ? "+ " : "  "}{l}</div>;
      })}
    </pre>
  );
}

export function AgentView() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = usePoll<Data>(`/api/agents/${id}`, 3000);
  const [showPrompt, setShowPrompt] = useState(false);
  const [tab, setTab] = useState<"runs" | "versions" | "controls">("runs");
  if (!data) return error ? <ErrorNote error={error} /> : <Loading />;
  const { agent, controls, executions } = data;
  const active = agent.configuration?.activeConfigVersion;
  // The latest prompt change: the one most likely to matter.
  const [v1, v2] = agent.configVersions.length >= 2 ? agent.configVersions.slice(-2) : [];
  const decided = executions.filter((e) => e.decisions[0]);
  const broke = decided.filter((e) => e.decisions[0].decisionType === "REFUND_APPROVED" && e.decisions[0].policyEligibility === "INELIGIBLE");
  const brokeVersions = [...new Set(broke.map((e) => e.configVersion.versionLabel))];
  const frozen = controls.filter((c) => c.state === "BLOCK");

  return (
    <>
      <PageHeader
        crumbs={<Link href="/app/agents" className="hover:text-foreground">Agents</Link>}
        title={agent.name}
        meta={<><span className="text-pretty">{agent.purpose}</span><span>{data.live ? "Live on TrueForge" : data.connected ? "Scripted sample agent, reports over the telemetry API" : "Recorded history (synthetic), no live runs"}</span></>}
      />
      <Lead>
        {decided.length === 0
          ? (data.live ? "No decisions recorded yet. Start traffic from Home." : data.connected ? "This agent reports tool calls, not decisions. Its runs are listed below." : "No recorded decisions.")
          : `${decided.length} decisions recorded. ${broke.length === 0 ? "None broke the refund policy." : `${broke.length} ${broke.length === 1 ? "refund" : "refunds"} broke the refund policy, all made by ${brokeVersions.join(" and ")}.`}`}
      </Lead>
      <div className="mb-10">
        <Stats>
          <Stat label="Running version" value={active?.versionLabel ?? "none"} />
          <Stat label="Decisions recorded" value={decided.length} />
          <Stat label="Broke policy" value={broke.length} tone={broke.length ? "danger" : "neutral"} />
          <Stat label="Tools frozen" value={frozen.length} tone={frozen.length ? "success" : "neutral"} />
        </Stats>
      </div>

      <Tabs label="Agent details" active={tab} onChange={setTab} tabs={[{ id: "runs", label: "Runs" }, { id: "versions", label: "Versions" }, { id: "controls", label: "Tool controls" }]} />
      <div {...tabPanel(tab)} className="flex flex-col gap-6">
        {tab === "runs" && (
          <Card title="Every run, newest first">
            {executions.length === 0 ? <Empty title="No runs yet">Start traffic from the demo guide on Home.</Empty> : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-data">
                  <thead className="border-b border-border text-label text-subtle">
                    <tr>{["Case", "Version", "Decision", "Policy says", "Outcome", "Actions taken", "Started"].map((h) => <th key={h} className="px-3 py-3 font-medium whitespace-nowrap first:pl-6 last:pr-6">{h}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {executions.map((e) => {
                      const d = e.decisions[0];
                      const writes = e.toolCalls.filter((t) => t.guardDecision !== "N_A");
                      const cell = "px-3 py-3 whitespace-nowrap first:pl-6 last:pr-6";
                      return (
                        <tr key={e.id} className="hover:bg-surface-elevated">
                          <td className={cell}><Link href={`/app/executions/${e.id}`} className="font-mono text-label text-foreground underline underline-offset-4 hover:text-accent">{e.taskId}</Link></td>
                          <td className={`${cell} text-muted`}>{e.configVersion.versionLabel}</td>
                          <td className={cell}>{d ? <Status value={d.decisionType} /> : <Status value={e.status} />}</td>
                          <td className={cell}>{d && <Status value={d.policyEligibility} />}</td>
                          <td className={cell}>{d?.outcomes[0] && <Status value={d.outcomes[0].outcomeState} />}{e.status === "FAILED" && <span title={e.errorMessage ?? ""}><Badge tone="danger">Failed</Badge></span>}</td>
                          <td className={cell}>
                            <span className="flex gap-3">{writes.map((w, i) => <span key={i} className={`font-mono text-label ${w.guardDecision === "BLOCK" ? "text-danger" : "text-muted"}`}>{w.toolName}{w.guardDecision === "BLOCK" ? " (blocked)" : ""}</span>)}</span>
                          </td>
                          <td className={`${cell} text-label text-subtle`}>{fmtTime(e.startedAt)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        )}

        {tab === "versions" && (
          <>
            {v1 && v2 && (
              <Card title={`What changed from ${v1.versionLabel} to ${v2.versionLabel}`} action={<button onClick={() => setShowPrompt((s) => !s)} aria-expanded={showPrompt} className={buttonClass("ghost")}>{showPrompt ? "Hide" : "Show"} full prompt</button>}>
                {showPrompt ? <PromptDiff before={v1} after={v2} /> : (
                  <ul className="flex flex-col gap-2 px-6 py-4">
                    {v2.promptText.split("\n").filter((l) => l.trim() && !v1.promptText.includes(l.trim())).map((l) => <li key={l} className="rounded-lg bg-danger/8 px-4 py-2.5 font-mono text-label break-words">+ {l}</li>)}
                  </ul>
                )}
              </Card>
            )}
            <Card title="Config versions">
              <ul className="divide-y divide-border">
                {agent.configVersions.map((v) => (
                  <li key={v.id} className="px-6 py-4">
                    <div className="flex flex-wrap items-center gap-3 text-data"><span className="font-medium">{v.versionLabel}</span>{active?.id === v.id && <Badge tone="success">Active</Badge>}<span className="ml-auto text-label text-subtle">{fmtDate(v.releasedAt)}</span></div>
                    <p className="mt-1 text-data text-muted text-pretty">{v.releaseNotes}</p>
                    <p className="mt-1 font-mono text-label text-subtle">{v.modelId}, prompt sha256:{v.promptHash.slice(0, 12)}</p>
                  </li>
                ))}
              </ul>
            </Card>
          </>
        )}

        {tab === "controls" && (
          <Card title="Tool controls">
            <ul className="divide-y divide-border">
              {controls.map((c) => (
                <li key={c.toolName} className="flex items-center justify-between gap-3 px-6 py-4 text-data">
                  <span className="font-mono">{c.toolName}</span><Status value={c.state} />
                </li>
              ))}
            </ul>
            <p className="border-t border-border px-6 py-3 text-label text-muted">Read tools are always allowed. Write tools pass the guard on every call.</p>
          </Card>
        )}
      </div>
    </>
  );
}
