"use client";
import { Bot, LayoutDashboard, LogOut, ScrollText, Settings, ShieldCheck, Siren } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, type ReactNode } from "react";
import { api, usePoll } from "@/lib/api";
import { Badge, buttonClass } from "./ui";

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
  { href: "/app", label: "Home", icon: LayoutDashboard, exact: true },
  { group: "Monitor", href: "/app/agents", label: "Agents", icon: Bot },
  { group: "Respond", href: "/app/incidents", label: "Incidents", icon: Siren, count: (p: Pulse) => p.openIncidents.length },
  { href: "/app/approvals", label: "Approvals", icon: ShieldCheck, count: (p: Pulse) => p.pendingApprovals },
  { group: "Records", href: "/app/audit", label: "Audit log", icon: ScrollText },
  { href: "/app/settings", label: "Settings", icon: Settings },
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
    const Icon = n.icon;
    return (
      <Fragment key={n.href}>
        {!compact && n.group && <div className="mt-5 mb-1 px-3 text-label text-subtle">{n.group}</div>}
        <Link
          href={n.href}
          aria-current={active ? "page" : undefined}
          className={`flex min-h-9 items-center gap-3 rounded-lg px-3 text-data whitespace-nowrap transition-colors ${active ? "bg-surface-elevated text-foreground" : "text-muted hover:bg-surface-elevated/60 hover:text-foreground"}`}
        >
          <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          {n.label}
          {count > 0 && <span className="ml-auto grid min-w-5 place-items-center rounded-full bg-accent/15 px-1.5 text-label font-medium text-accent tabular-nums">{count}</span>}
        </Link>
      </Fragment>
    );
  });

  // The one-glance state of the system, most urgent first.
  const state = !pulse.data ? null
    : waiting ? { tone: "accent" as const, text: "Waiting for your approval", href: "/app/approvals" }
    : blocked.length ? { tone: "danger" as const, text: `${blocked.map((b) => b.toolName).join(", ")} is frozen`, href: "/app/agents" }
    : pulse.data.openIncidents.length ? { tone: "accent" as const, text: "Incident open", href: "/app/incidents" }
    : { tone: "success" as const, text: "All clear", href: "/app" };

  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2">Skip to content</a>
      <aside className="sticky top-0 flex h-dvh w-56 shrink-0 flex-col border-r border-border bg-background max-md:hidden">
        <Link href="/" className="flex h-14 items-center px-6 text-title font-medium tracking-tight">
          RogueLens
        </Link>
        <nav aria-label="Console" className="flex flex-col gap-0.5 px-3">
          {links(false)}
        </nav>
        <div className="mt-auto flex items-center gap-2 border-t border-border px-4 py-3">
          <div className="min-w-0 flex-1 text-label">
            <div className="truncate font-medium text-foreground">{me.data?.operator.displayName ?? "…"}</div>
            <div className="truncate text-subtle">{me.data?.operator.email}</div>
          </div>
          <button onClick={logout} aria-label="Sign out" title="Sign out" className="grid size-10 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-elevated hover:text-foreground">
            <LogOut className="size-[18px]" aria-hidden />
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b border-border bg-background px-4 text-label md:px-8">
          <Link href="/" className="text-data font-semibold md:hidden">RogueLens</Link>
          <span className="text-muted max-sm:hidden">Demo workspace, synthetic data only</span>
          {state && (
            <Link href={state.href} className="ml-auto rounded-full"><Badge tone={state.tone}>{state.text}</Badge></Link>
          )}
        </header>
        {/* Below md the sidebar is hidden; this row keeps every page one tap away. */}
        <nav aria-label="Console" className="sticky top-14 z-10 flex gap-1 overflow-x-auto border-b border-border bg-background px-3 py-1 md:hidden">
          {links(true)}
          <button onClick={logout} className={buttonClass("ghost")}>Sign out</button>
        </nav>
        {showAlert && next && (
          <div role="status" className="sticky top-14 z-10 border-b border-accent/30 bg-background max-md:top-[109px]">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-accent/8 px-4 py-2.5 text-data md:px-8">
              <ShieldCheck className="size-5 shrink-0 text-accent" aria-hidden />
              <span className="min-w-0 flex-1 basis-64 font-medium text-foreground">
                RogueLens is waiting for your approval to {ASK[next.actionType]?.(next.toolName) ?? "act"}{waiting > 1 ? ` (and ${waiting - 1} more)` : ""}. Nothing changes until you decide.
              </span>
              <Link href={`/app/incidents/${next.incidentId}`} className={buttonClass("primary")}>Review</Link>
            </div>
          </div>
        )}
        <main id="main" className="mx-auto w-full max-w-[1120px] flex-1 px-4 py-10 md:px-10">{children}</main>
      </div>
    </div>
  );
}
