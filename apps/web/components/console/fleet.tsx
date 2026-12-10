import Link from "next/link";
import { fmtAgo } from "@/lib/api";

export type FleetAgent = {
  id: string; slug: string; name: string; live: boolean; version: string | null; decisions7d: number; policyBreaks7d: number;
  openIncident: { id: string; status: string } | null; frozenTools: string[]; lastResolved: { id: string; resolvedAt: string | null } | null;
};

/** What a person should read first about each agent: red for harm, blue for "someone is on it", muted otherwise. */
function State({ a }: { a: FleetAgent }) {
  if (a.frozenTools.length) return <span className="text-danger">Frozen: <span className="font-mono">{a.frozenTools.join(", ")}</span></span>;
  if (a.openIncident) return <span className="text-accent">Incident open</span>;
  if (a.lastResolved) return <span className="text-muted">Healthy, last incident resolved {fmtAgo(a.lastResolved.resolvedAt)}</span>;
  return <span className="text-muted">Healthy</span>;
}

/** Every monitored agent in one table. The live agent runs on TrueForge; the others replay recorded synthetic history. */
export function FleetTable({ agents }: { agents: FleetAgent[] }) {
  return (
    <div className="-mx-4 overflow-x-auto">
      <table className="w-full text-data sm:min-w-[640px]">
        <thead>
          <tr className="text-left text-label text-subtle">
            <th className="px-4 py-2 font-normal">Agent</th>
            <th className="px-4 py-2 font-normal max-sm:hidden">Version</th>
            <th className="px-4 py-2 text-right font-normal max-sm:hidden">Decisions, 7 days</th>
            <th className="px-4 py-2 text-right font-normal">Broke policy</th>
            <th className="px-4 py-2 font-normal">State</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border border-t border-border">
          {agents.map((a) => {
            const href = a.openIncident ? `/app/incidents/${a.openIncident.id}` : a.lastResolved ? `/app/incidents/${a.lastResolved.id}` : `/app/agents/${a.id}`;
            return (
              <tr key={a.id} className="hover:bg-surface-elevated">
                <td className="px-4 py-3">
                  <Link href={`/app/agents/${a.id}`} className="text-foreground hover:underline">{a.name}</Link>
                  <span className="mt-0.5 block text-label text-subtle">{a.live ? "Live on TrueForge" : "Recorded history (synthetic)"}</span>
                </td>
                <td className="px-4 py-3 text-muted max-sm:hidden">{a.version ?? "—"}</td>
                <td className="px-4 py-3 text-right tabular-nums text-muted max-sm:hidden">{a.decisions7d}</td>
                <td className={`px-4 py-3 text-right tabular-nums ${a.policyBreaks7d ? "text-danger" : "text-muted"}`}>{a.policyBreaks7d}</td>
                <td className="px-4 py-3"><Link href={href} className="hover:underline"><State a={a} /></Link></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
