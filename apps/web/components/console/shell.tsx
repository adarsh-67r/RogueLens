"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { api, usePoll } from "@/lib/api";
import { buttonClass } from "./ui";

type Me = { operator: { displayName: string; email: string; role: string } };
type Pulse = {
  pendingApprovals: number; controls: { toolName: string; state: string }[]; openIncidents: { id: string }[];
  nextApproval: { id: string; incidentId: string; actionType: string; toolName: string | null } | null;
};

const ASK: Record<string, (tool: string | null) => string> = {
  QUARANTINE_TOOL: (t) => `freeze ${t}`,
  RESTORE_TOOL: (t) => `unfreeze ${t}`,
  SWITCH_CONFIG_VERSION: () => "roll the agent back",
};
const TITLE_PREFIX = /^\(\d+\) Approval needed · /;

const NAV = [
  { href: "/app", label: "Overview", exact: true },
  { href: "/app/agents", label: "Agents" },
  { href: "/app/incidents", label: "Incidents", count: (p: Pulse) => p.openIncidents.length },
  { href: "/app/approvals", label: "Approvals", count: (p: Pulse) => p.pendingApprovals },
  { href: "/app/audit", label: "Audit log" },
  { href: "/app/settings", label: "Settings" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const me = usePoll<Me>("/api/auth/me", 0);
  const pulse = usePoll<Pulse>("/api/overview", 4000);
  const blocked = pulse.data?.controls.filter((c) => c.state !== "ALLOW") ?? [];
  const waiting = pulse.data?.pendingApprovals ?? 0;
  const next = pulse.data?.nextApproval;
  // Hidden where the approval panel itself is on screen.
  const showAlert = !!next && path !== "/app/approvals" && path !== `/app/incidents/${next.incidentId}`;

  // The tab shows the wait too, so the operator notices from another tab or window.
  useEffect(() => {
    const apply = () => {
      const base = document.title.replace(TITLE_PREFIX, "");
      const next = waiting ? `(${waiting}) Approval needed · ${base}` : base;
      if (document.title !== next) document.title = next;
    };
    apply();
    // Next writes the new page's title after a navigation, so re-apply whenever the head changes.
    const watcher = new MutationObserver(apply);
    watcher.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => watcher.disconnect();
  }, [waiting]);

  const logout = async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    window.location.assign("/login");
  };

  const links = (compact: boolean) => NAV.map((n) => {
    const active = n.exact ? path === n.href : path.startsWith(n.href);
    const count = pulse.data && n.count ? n.count(pulse.data) : 0;
    return (
      <Link
        key={n.href}
        href={n.href}
        aria-current={active ? "page" : undefined}
        className={`flex items-center justify-between gap-2 rounded-md px-2.5 text-data whitespace-nowrap transition-colors ${compact ? "min-h-9" : "py-1.5"} ${active ? "bg-surface-elevated text-foreground" : "text-muted hover:text-foreground"}`}
      >
        {n.label}
        {count > 0 && <span className="rounded bg-danger/15 px-1.5 text-label text-danger tabular-nums">{count}</span>}
      </Link>
    );
  });

  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2">Skip to content</a>
      <aside className="sticky top-0 flex h-dvh w-[220px] shrink-0 flex-col border-r border-border bg-background max-md:hidden">
        <Link href="/" className="px-4 py-4 text-sm font-semibold">
          RogueLens
        </Link>
        <nav aria-label="Console" className="flex flex-col gap-0.5 px-2">
          {links(false)}
        </nav>
        <div className="mt-auto border-t border-border px-4 py-3 text-xs">
          <div className="truncate text-foreground">{me.data?.operator.displayName ?? "…"}</div>
          <div className="truncate text-subtle">{me.data?.operator.email}</div>
          <button onClick={logout} className={`mt-2 -ml-3 ${buttonClass("ghost")}`}>Sign out</button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-11 items-center gap-3 border-b border-border bg-background px-5 text-label md:px-6">
          <span className="font-medium text-foreground">Demo workspace</span>
          <span className="text-subtle max-sm:hidden">Synthetic data only</span>
          <div className="ml-auto flex items-center gap-2">
            {blocked.length > 0 ? (
              <Link href="/app/agents" className="rounded bg-danger/12 px-2 py-1 font-medium text-danger hover:bg-danger/20">
                Frozen: <span className="font-mono">{blocked.map((b) => b.toolName).join(", ")}</span>
              </Link>
            ) : pulse.data ? (
              <span className="text-subtle">
                All tools allowed
              </span>
            ) : null}
          </div>
        </header>
        {/* Below md the sidebar is hidden; this row keeps every page one tap away. */}
        <nav aria-label="Console" className="sticky top-11 z-10 flex gap-1 overflow-x-auto border-b border-border bg-background px-4 py-1 md:hidden">
          {links(true)}
        </nav>
        {showAlert && next && (
          <div role="status" className="sticky top-11 z-10 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-accent/40 bg-accent/10 px-5 py-2.5 text-data max-md:top-[89px] md:px-6">
            <span className="text-foreground">
              RogueLens is waiting for your approval to {ASK[next.actionType]?.(next.toolName) ?? "act"}{waiting > 1 ? ` (and ${waiting - 1} more)` : ""}. Nothing changes until you decide.
            </span>
            <Link href={`/app/incidents/${next.incidentId}`} className={`ml-auto ${buttonClass("primary")}`}>Review</Link>
          </div>
        )}
        <main id="main" className="mx-auto w-full max-w-[1180px] flex-1 px-5 py-8 md:px-6">{children}</main>
      </div>
    </div>
  );
}
