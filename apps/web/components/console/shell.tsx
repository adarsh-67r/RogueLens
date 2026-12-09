"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { api, usePoll } from "@/lib/api";

type Me = { operator: { displayName: string; email: string; role: string } };
type Pulse = { pendingApprovals: number; controls: { toolName: string; state: string }[]; openIncidents: { id: string }[] };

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

  const logout = async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    window.location.assign("/login");
  };

  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2">Skip to content</a>
      <aside className="sticky top-0 flex h-dvh w-[220px] shrink-0 flex-col border-r border-border bg-background max-md:hidden">
        <Link href="/" className="flex items-center gap-2 px-4 py-4 text-sm font-semibold tracking-tight">
          <span className="grid size-5 place-items-center rounded bg-foreground text-[10px] font-bold text-background">RL</span>
          RogueLens
        </Link>
        <nav aria-label="Console" className="flex flex-col gap-0.5 px-2">
          {NAV.map((n) => {
            const active = n.exact ? path === n.href : path.startsWith(n.href);
            const count = pulse.data && n.count ? n.count(pulse.data) : 0;
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center justify-between rounded-md px-2.5 py-1.5 text-[13px] transition-colors ${active ? "bg-surface-elevated text-foreground" : "text-muted hover:text-foreground"}`}
              >
                {n.label}
                {count > 0 && <span className="rounded bg-danger/15 px-1.5 font-mono text-[11px] text-danger">{count}</span>}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto border-t border-border px-4 py-3 text-xs">
          <div className="truncate text-foreground">{me.data?.operator.displayName ?? "…"}</div>
          <div className="truncate text-subtle">{me.data?.operator.email}</div>
          <button onClick={logout} className="mt-2 text-muted hover:text-foreground">Sign out</button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-11 items-center gap-3 border-b border-border bg-background/90 px-6 text-xs backdrop-blur">
          <span className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] tracking-wider text-muted">DEMO</span>
          <span className="text-muted">Synthetic data only</span>
          <div className="ml-auto flex items-center gap-2">
            {blocked.length > 0 ? (
              <Link href="/app/agents" className="flex items-center gap-1.5 rounded-full border border-danger/40 bg-danger/10 px-2.5 py-1 font-mono text-[11px] text-danger">
                <span className="size-1.5 animate-pulse rounded-full bg-danger" aria-hidden />
                {blocked.map((b) => b.toolName).join(", ")} frozen
              </Link>
            ) : pulse.data ? (
              <span className="flex items-center gap-1.5 font-mono text-[11px] text-subtle">
                <span className="size-1.5 rounded-full bg-success" aria-hidden />all tools allowed
              </span>
            ) : null}
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-[1180px] flex-1 px-6 py-8">{children}</main>
      </div>
    </div>
  );
}
