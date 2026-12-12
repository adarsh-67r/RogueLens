import Link from "next/link";
import { fmtAgo } from "@/lib/api";
import { Badge, FrozenBadge } from "./ui";

export type FleetAgent = {
  id: string; slug: string; name: string; live: boolean; connected?: boolean; version: string | null; decisions7d: number; policyBreaks7d: number;
  openIncident: { id: string; status: string } | null; frozenTools: string[]; lastResolved: { id: string; resolvedAt: string | null } | null;
};

/** What a person should read first about each agent. */
export function State({ a }: { a: FleetAgent }) {
  if (a.frozenTools.length) return <FrozenBadge>Frozen: {a.frozenTools.join(", ")}</FrozenBadge>;
  if (a.openIncident) return <Badge tone="accent">Incident open</Badge>;
  return <Badge tone="success">{a.lastResolved ? `Healthy, last incident resolved ${fmtAgo(a.lastResolved.resolvedAt)}` : "Healthy"}</Badge>;
}

/** Every monitored agent in one table. The live agent runs on TrueForge; the others replay recorded synthetic history. */
export function FleetTable({ agents }: { agents: FleetAgent[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-data sm:min-w-[640px]">
        <thead>
          <tr className="border-b border-border text-left text-label text-subtle">
            <th className="px-6 py-3 font-medium">Agent</th>
            <th className="px-4 py-3 font-medium max-sm:hidden">Version</th>
            <th className="px-4 py-3 text-right font-medium max-sm:hidden">Decisions, 7 days</th>
            <th className="px-4 py-3 text-right font-medium">Broke policy</th>
            <th className="px-6 py-3 font-medium">State</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {agents.map((a) => {
            const href = a.openIncident ? `/app/incidents/${a.openIncident.id}` : a.lastResolved ? `/app/incidents/${a.lastResolved.id}` : `/app/agents/${a.id}`;
            return (
              <tr key={a.id} className="hover:bg-surface-elevated">
                <td className="px-6 py-4">
                  <Link href={`/app/agents/${a.id}`} className="font-semibold text-foreground hover:underline">{a.name}</Link>
                  <span className="mt-0.5 block text-label text-subtle">{a.live ? "Live on TrueForge" : a.connected ? "Reports over the telemetry API" : "Recorded history (synthetic)"}</span>
                </td>
                <td className="px-4 py-4 text-muted max-sm:hidden">{a.version ?? "—"}</td>
                <td className="px-4 py-4 text-right tabular-nums text-muted max-sm:hidden">{a.connected ? "—" : a.decisions7d}</td>
                <td className={`px-4 py-4 text-right tabular-nums ${a.policyBreaks7d ? "font-semibold text-danger" : "text-muted"}`}>{a.connected ? "—" : a.policyBreaks7d}</td>
                <td className="px-6 py-4"><Link href={href} className="inline-block rounded-full hover:opacity-80"><State a={a} /></Link></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
