"use client";
import { useEffect, useState } from "react";
import { api, fmtTime, short } from "@/lib/api";
import { statusLabel } from "@/lib/labels";
import { ShieldCheck, TimerOff } from "lucide-react";
import { Button, Status } from "./ui";

export type Approval = {
  id: string; incidentId: string; agentId: string; workspaceId: string; toolName: string | null; actionType: string; targetState: string;
  payloadJson: { reason?: string; targetConfigVersionId?: string; runtime?: unknown }; payloadHash: string; expectedControlVersion: number;
  requestedBy: string; status: string; decisionRationale: string | null; expiresAt: string; decidedAt: string | null; executedAt: string | null;
  failureReason: string | null; createdAt: string;
};

/** Still answerable: PENDING and not past its expiry. The API marks expiry lazily, so the clock decides here. */
export const isWaiting = (a: Pick<Approval, "status" | "expiresAt">) => a.status === "PENDING" && Date.parse(a.expiresAt) > Date.now();

/** What the Approve button does, in the operator's words: the label names the change, never just "Approve". */
const APPROVE_LABEL: Record<string, (a: Approval, label?: string) => string> = {
  QUARANTINE_TOOL: (a) => `Approve: freeze ${a.toolName}`,
  RESTORE_TOOL: (a) => `Approve: unfreeze ${a.toolName}`,
  SWITCH_CONFIG_VERSION: (_a, label) => `Approve: roll back to ${label ?? "that version"}`,
};

const ACTION_TEXT: Record<string, (a: Approval, label?: string) => string> = {
  QUARANTINE_TOOL: (a) => `Freeze ${a.toolName}: the agent can no longer call it`,
  RESTORE_TOOL: (a) => `Unfreeze ${a.toolName}: the agent can call it again`,
  SWITCH_CONFIG_VERSION: (_a, label) => `Roll the agent back to ${label ?? "another config version"}`,
};

/** Under a minute left: the countdown turns amber so it is noticed. */
const left60 = (c: string) => c.startsWith("0:");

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

  const expired = countdown === "expired";
  const decide = async (decision: "APPROVE" | "REJECT") => {
    if (expired) return setError("This request expired, so it can no longer be applied. Ask for it again from the incident.");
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
    <section aria-label="Approval request" className={`overflow-hidden rounded-2xl border bg-surface/75 backdrop-blur-xl ${expired ? "border-border" : "border-accent/50 shadow-[0_12px_40px_-16px] shadow-accent/25"}`}>
      <div className={`flex flex-wrap items-center gap-2.5 border-b border-border px-6 py-3 text-data ${expired ? "" : "bg-accent/6"}`}>
        {expired ? <TimerOff className="size-5 text-warning" aria-hidden /> : <ShieldCheck className="size-5 text-accent" aria-hidden />}
        <span className={`font-medium ${expired ? "text-warning" : "text-accent"}`}>{expired ? "Expired before anyone decided" : "Waiting for your approval"}</span>
        {!expired && <span className={`ml-auto tabular-nums ${left60(countdown) ? "text-warning" : "text-muted"}`}>Expires in {countdown}</span>}
      </div>
      <div className="px-6 py-5">
        <p className="text-[1.1875rem] leading-8 font-medium text-foreground text-balance">{ACTION_TEXT[approval.actionType]?.(approval, versionLabel) ?? approval.actionType}</p>
        {approval.payloadJson.reason && <p className="mt-2 max-w-3xl text-data text-muted text-pretty">“{approval.payloadJson.reason}” <span className="text-subtle">({approval.requestedBy})</span></p>}
        {viaRuntime && (
          <p className="mt-2 max-w-3xl text-data text-muted text-pretty">
            The investigator’s TrueForge turn is paused on this tool call. Approving lets the call run; rejecting means it never runs.
          </p>
        )}
        {expired ? (
          <p className="mt-4 max-w-2xl text-data text-muted text-pretty">Nothing was changed. An expired request can no longer be applied; investigate again from the incident to ask for it again.</p>
        ) : <>
        <label className="mt-5 block max-w-2xl text-data font-medium text-foreground">
          Your reason <span className="font-normal text-muted">(required, recorded in the audit log)</span>
          <textarea value={rationale} onChange={(e) => setRationale(e.target.value)} rows={2}
            placeholder="e.g. The evidence shows the new version skips a required check."
            className="mt-2 w-full resize-none rounded-lg border border-border bg-background px-3 py-2.5 text-data font-normal text-foreground outline-none placeholder:text-subtle focus:border-accent focus-visible:ring-2 focus-visible:ring-accent/40" />
        </label>
        {error && <p role="alert" className="mt-2 text-data text-danger">{error}</p>}
        <div className="mt-4 flex flex-wrap gap-3">
          <Button variant="primary" onClick={() => decide("APPROVE")} busy={busy === "APPROVE"} disabled={!!busy || expired}>
            {APPROVE_LABEL[approval.actionType]?.(approval, versionLabel) ?? "Approve"}
          </Button>
          <Button onClick={() => decide("REJECT")} busy={busy === "REJECT"} disabled={!!busy || expired}>Reject, change nothing</Button>
        </div>
        </>}
      </div>
      {/* What the approval is bound to: kept for auditors, folded away so the decision reads first. */}
      <details className="group border-t border-border px-6 py-3 text-label">
      <summary className="cursor-pointer text-subtle hover:text-foreground">Technical details: what this approval is bound to</summary>
      <dl className="mt-2 flex flex-wrap gap-x-8 gap-y-1">
        <div className="flex gap-2"><dt className="text-subtle">Scope</dt><dd className="font-mono text-muted">{scope}</dd></div>
        <div className="flex gap-2"><dt className="text-subtle">Target</dt><dd className="font-mono text-muted">{approval.targetState === "BLOCK" || approval.targetState === "ALLOW" ? statusLabel(approval.targetState) : versionLabel ?? short(approval.targetState)}</dd></div>
        <div className="flex gap-2"><dt className="text-subtle">Payload</dt><dd className="font-mono text-muted">sha256:{approval.payloadHash.slice(0, 16)}…</dd></div>
        <div className="flex gap-2"><dt className="text-subtle">Control version</dt><dd className="text-muted">expects v{approval.expectedControlVersion}</dd></div>
      </dl>
      </details>
    </section>
  );
}

export function ApprovalRow({ approval, versionLabel }: { approval: Approval; versionLabel?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-6 py-4 text-data">
      <span className="min-w-0 flex-1 basis-64 font-medium text-foreground">{ACTION_TEXT[approval.actionType]?.(approval, versionLabel) ?? approval.actionType}</span>
      <Status value={approval.status === "PENDING" && !isWaiting(approval) ? "EXPIRED" : approval.status} />
      <span className="basis-full text-label text-subtle">Requested {fmtTime(approval.createdAt)} by {approval.requestedBy}</span>
      {approval.decisionRationale && <p className="w-full text-muted">“{approval.decisionRationale}”{approval.failureReason && <span className="block text-danger">{approval.failureReason}</span>}</p>}
    </div>
  );
}
