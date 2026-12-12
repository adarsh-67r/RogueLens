"use client";
import { Bot, CloudOff, LayoutDashboard, LogOut, PanelLeftClose, PanelLeftOpen, ScrollText, Settings, ShieldCheck, Siren } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { api, usePoll } from "@/lib/api";
import { Badge, Logo, buttonClass } from "./ui";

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

const SIDEBAR_KEY = "rl-sidebar";
const subscribeSidebar = (onChange: () => void) => {
  window.addEventListener(SIDEBAR_KEY, onChange);
  return () => window.removeEventListener(SIDEBAR_KEY, onChange);
};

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

  // Collapsed to an icon rail; remembered per browser. The server always renders it wide.
  const narrow = useSyncExternalStore(subscribeSidebar, () => localStorage.getItem(SIDEBAR_KEY) === "narrow", () => false);
  const toggle = () => {
    localStorage.setItem(SIDEBAR_KEY, narrow ? "wide" : "narrow");
    window.dispatchEvent(new Event(SIDEBAR_KEY));
  };

  const logout = async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    window.location.assign("/login");
  };

  const links = (compact: boolean, iconOnly = false) => NAV.map((n) => {
    const active = n.exact ? path === n.href : path.startsWith(n.href);
    const count = pulse.data && n.count ? n.count(pulse.data) : 0;
    const Icon = n.icon;
    return (
      <Fragment key={n.href}>
        {!compact && n.group && (iconOnly
          ? <div className="mx-auto my-3 h-px w-6 bg-white/[0.08]" aria-hidden />
          : <div className="mt-5 mb-1 px-3 text-label text-subtle">{n.group}</div>)}
        <Link
          href={n.href}
          aria-current={active ? "page" : undefined}
          title={iconOnly ? n.label : undefined}
          className={`relative flex min-h-9 max-md:min-h-11 items-center gap-3 rounded-lg text-data whitespace-nowrap transition-colors ${iconOnly ? "justify-center px-0" : "px-3"} ${active ? "bg-white/[0.06] text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]" : "text-muted hover:bg-white/[0.04] hover:text-foreground"}`}
        >
          <Icon className={`size-4 shrink-0 ${active ? "text-accent" : ""}`} strokeWidth={1.75} aria-hidden />
          <span className={iconOnly ? "sr-only" : undefined}>{n.label}</span>
          {count > 0 && (iconOnly
            ? <span className="absolute top-1 right-2 grid min-w-4 place-items-center rounded-full bg-accent px-1 text-[0.625rem] leading-4 font-semibold text-background tabular-nums">{count}</span>
            : <span className="ml-auto grid min-w-5 place-items-center rounded-full bg-accent/15 px-1.5 text-label font-medium text-accent tabular-nums">{count}</span>)}
        </Link>
      </Fragment>
    );
  });

  // The one-glance state of the system, most urgent first.
  const state = !pulse.data ? null
    : waiting ? { tone: "accent" as const, text: "Waiting for your approval", href: "/app/approvals" }
    : blocked.length ? { tone: "success" as const, text: `${blocked.map((b) => b.toolName).join(", ")} is frozen`, href: "/app/agents" }
    : pulse.data.openIncidents.length ? { tone: "accent" as const, text: "Incident open", href: "/app/incidents" }
    : { tone: "success" as const, text: "All clear", href: "/app" };

  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2">Skip to content</a>
      {/* Floats off the page edge as a glass panel, like the landing page's navbar. */}
      <aside className={`sticky top-3 my-3 ml-3 flex h-[calc(100dvh-1.5rem)] ${narrow ? "w-16" : "w-56"} shrink-0 flex-col transition-[width] duration-300 ease-[var(--ease-out-expo)] motion-reduce:transition-none overflow-hidden rounded-3xl border border-white/[0.08] bg-white/[0.03] shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_40px_80px_-40px_rgba(0,0,0,0.9)] backdrop-blur-2xl max-md:hidden`}>
        <Link href="/" title={narrow ? "RogueLens" : undefined} className={`flex h-14 items-center gap-2.5 text-title font-medium tracking-tight ${narrow ? "justify-center" : "px-5"}`}>
          <Logo className="size-6 shrink-0" />
          <span className={narrow ? "sr-only" : undefined}>RogueLens</span>
        </Link>
        <nav aria-label="Console" className={`flex flex-col gap-0.5 ${narrow ? "px-2" : "px-3"}`}>
          {links(false, narrow)}
        </nav>
        <button type="button" onClick={toggle} aria-label={narrow ? "Expand sidebar" : "Collapse sidebar"} title={narrow ? "Expand sidebar" : "Collapse sidebar"}
          className={`mt-auto mb-2 flex min-h-9 items-center gap-3 rounded-lg text-data text-subtle transition-colors hover:bg-white/[0.04] hover:text-foreground ${narrow ? "mx-2 justify-center" : "mx-3 px-3"}`}>
          {narrow ? <PanelLeftOpen className="size-4" strokeWidth={1.75} aria-hidden /> : <><PanelLeftClose className="size-4" strokeWidth={1.75} aria-hidden />Collapse</>}
        </button>
        <div className={`flex items-center gap-2.5 border-t border-white/[0.08] py-3 ${narrow ? "flex-col px-2" : "px-4"}`}>
          <span title={narrow ? me.data?.operator.displayName : undefined} className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-elevated text-label font-medium text-muted" aria-hidden>
            {me.data?.operator.displayName.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
          </span>
          <div className={`min-w-0 flex-1 text-label ${narrow ? "sr-only" : ""}`}>
            <div className="truncate font-medium text-foreground">{me.data?.operator.displayName ?? "…"}</div>
            <div className="truncate text-subtle">{me.data?.operator.email}</div>
          </div>
          <button onClick={logout} aria-label="Sign out" title="Sign out" className="grid size-10 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-elevated hover:text-foreground">
            <LogOut className="size-[18px]" aria-hidden />
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b border-border bg-background/70 px-4 text-label backdrop-blur-xl md:px-8">
          <Link href="/" className="flex items-center gap-2 text-data font-semibold md:hidden"><Logo className="size-5" />RogueLens</Link>
          <span className="text-muted max-sm:hidden">Demo workspace, synthetic data only</span>
          {state && (
            <Link href={state.href} className="ml-auto rounded-full"><Badge tone={state.tone}>{state.text}</Badge></Link>
          )}
        </header>
        {/* Below md the sidebar is hidden; this row keeps every page one tap away. */}
        <nav aria-label="Console" className="flex gap-1 overflow-x-auto [scrollbar-width:none] border-b border-border bg-background/70 px-3 py-1 backdrop-blur-xl md:hidden">
          {links(true)}
          <button onClick={logout} className={buttonClass("ghost")}>Sign out</button>
        </nav>
        {showAlert && next && (
          <div role="status" className="sticky top-14 z-10 border-b border-accent/30 bg-background/80 backdrop-blur-xl">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-accent/8 px-4 py-2.5 text-data md:px-8">
              <ShieldCheck className="size-5 shrink-0 text-accent" aria-hidden />
              <span className="min-w-0 flex-1 basis-64 font-medium text-foreground">
                RogueLens is waiting for your approval to {ASK[next.actionType]?.(next.toolName) ?? "act"}{waiting > 1 ? ` (and ${waiting - 1} more)` : ""}. Nothing changes until you decide.
              </span>
              <Link href={`/app/incidents/${next.incidentId}`} className={buttonClass("primary")}>Review</Link>
            </div>
          </div>
        )}
        {pulse.error && pulse.data && (
          // Pages keep the last answer they got; say so instead of letting stale figures pass as live.
          <div role="alert" className="flex items-center gap-2.5 border-b border-warning/30 bg-warning/8 px-4 py-2.5 text-data text-foreground md:px-8">
            <CloudOff className="size-4 shrink-0 text-warning" aria-hidden />
            Lost contact with the RogueLens API. Pages show what they last loaded; retrying every few seconds.
          </div>
        )}
        <main id="main" className="mx-auto w-full max-w-[1120px] flex-1 px-4 py-10 md:px-10">{children}</main>
      </div>
    </div>
  );
}
