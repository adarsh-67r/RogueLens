"use client";
import { useEffect, useState } from "react";
import { api, fmtTime, short } from "@/lib/api";
import { Button, Status } from "./ui";

export type Approval = {
  id: string; incidentId: string; agentId: string; workspaceId: string; toolName: string | null; actionType: string; targetState: string;
  payloadJson: { reason?: string; targetConfigVersionId?: string; runtime?: unknown }; payloadHash: string; expectedControlVersion: number;
  requestedBy: string; status: string; decisionRationale: string | null; expiresAt: string; decidedAt: string | null; executedAt: string | null;
  failureReason: string | null; createdAt: string;
};

const ACTION_TEXT: Record<string, (a: Approval, label?: string) => string> = {
  QUARANTINE_TOOL: (a) => `Freeze ${a.toolName}: the agent can no longer call it`,
  RESTORE_TOOL: (a) => `Unfreeze ${a.toolName}: the agent can call it again`,
  SWITCH_CONFIG_VERSION: (_a, label) => `Roll the agent back to ${label ?? "another config version"}`,
};

function useCountdown(iso: string) {
  const [left, setLeft] = useState(() => new Date(iso).getTime() - Date.now());
  useEffect(() => {
    const t = setInterval(() => setLeft(new Date(iso).getTime() - Date.now()), 1000);
    return () => clearInterval(t);
  }, [iso]);
  if (left <= 0) return "expired";
  const m = Math.floor(left / 60000);
  return `${m}:${String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}`;
}

/** The exact point where nothing irreversible happens until a signed-in operator decides. */
export function ApprovalPanel({ approval, versionLabel, onDecided }: { approval: Approval; versionLabel?: string; onDecided: () => void }) {
  const [rationale, setRationale] = useState("");
  const [busy, setBusy] = useState<"APPROVE" | "REJECT" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const countdown = useCountdown(approval.expiresAt);
  const scope = `${short(approval.workspaceId)}:${short(approval.agentId)}:${approval.toolName ?? "config"}`;
  const viaRuntime = !!approval.payloadJson.runtime;

  const decide = async (decision: "APPROVE" | "REJECT") => {
    if (rationale.trim().length < 3) return setError("Write a short reason. It is stored with your decision in the audit log.");
    setBusy(decision);
    setError(null);
    try {
      await api(`/api/approvals/${approval.id}/decision`, { body: { decision, rationale: rationale.trim(), expectedControlVersion: approval.expectedControlVersion } });
      onDecided();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="overflow-hidden rounded-lg border border-warning/50 bg-warning/[0.04]">
      <div className="flex items-center gap-2 border-b border-warning/30 px-4 py-2.5 text-xs">
        <span className="size-1.5 animate-pulse rounded-full bg-warning" aria-hidden />
        <span className="font-medium text-warning">Waiting for your approval</span>
        <span className="ml-auto font-mono text-muted tabular-nums">expires in {countdown}</span>
      </div>
      <div className="px-4 py-4">
        <p className="text-base font-medium text-foreground text-balance">{ACTION_TEXT[approval.actionType]?.(approval, versionLabel) ?? approval.actionType}</p>
        {approval.payloadJson.reason && <p className="mt-1.5 text-sm text-muted text-pretty">“{approval.payloadJson.reason}” <span className="text-subtle">— {approval.requestedBy}</span></p>}
        {viaRuntime && (
          <p className="mt-3 text-xs text-muted text-pretty">
            The investigator’s TrueForge turn is paused on this tool call. Approving lets the call run; rejecting means it never runs.
          </p>
        )}
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-md border border-border bg-background px-3 py-2.5 font-mono text-[11px]">
          <dt className="text-subtle">scope</dt><dd className="truncate text-foreground">{scope}</dd>
          <dt className="text-subtle">target</dt><dd className="text-foreground">{approval.targetState === "BLOCK" || approval.targetState === "ALLOW" ? approval.targetState : versionLabel ?? short(approval.targetState)}</dd>
          <dt className="text-subtle">payload</dt><dd className="truncate text-muted">sha256:{approval.payloadHash.slice(0, 16)}…</dd>
          <dt className="text-subtle">control version</dt><dd className="text-muted">expects v{approval.expectedControlVersion}</dd>
        </dl>
        <label className="mt-4 block text-xs text-muted">
          Your reason (required, recorded in the audit log)
          <textarea value={rationale} onChange={(e) => setRationale(e.target.value)} rows={2}
            placeholder="e.g. Evidence shows v2 skips the policy check for GOLD customers."
            className="mt-1.5 w-full resize-none rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-subtle focus:border-accent" />
        </label>
        {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
        <div className="mt-3 flex gap-2">
          <Button variant="primary" onClick={() => decide("APPROVE")} busy={busy === "APPROVE"} disabled={!!busy}>Approve</Button>
          <Button onClick={() => decide("REJECT")} busy={busy === "REJECT"} disabled={!!busy}>Reject</Button>
        </div>
      </div>
    </div>
  );
}

export function ApprovalRow({ approval, versionLabel }: { approval: Approval; versionLabel?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-xs">
      <Status value={approval.status} />
      <span className="min-w-0 flex-1 text-foreground">{ACTION_TEXT[approval.actionType]?.(approval, versionLabel) ?? approval.actionType}</span>
      <span className="text-subtle">requested {fmtTime(approval.createdAt)} by {approval.requestedBy}</span>
      {approval.decisionRationale && <p className="w-full text-muted">“{approval.decisionRationale}”{approval.failureReason && <span className="text-danger"> · {approval.failureReason}</span>}</p>}
    </div>
  );
}
