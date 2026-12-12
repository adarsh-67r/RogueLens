"use client";

import { CheckCircle2, CircleAlert, CircleDashed } from "lucide-react";
import { useEffect, useState } from "react";

type Health = { status: string; db: "ok" | "down"; trueforge: { status: "ok" | "down"; latencyMs?: number } };
type State = { kind: "loading" } | { kind: "ok" | "degraded"; health: Health; at: Date } | { kind: "unreachable"; at: Date };

// Plain fetch, not lib/api.ts: a 503 still carries a body that says which part is down.
async function check(): Promise<State> {
  try {
    const res = await fetch("/api/health", { cache: "no-store" });
    const health = (await res.json()) as Health;
    if (!health || typeof health.db !== "string") throw new Error("not health");
    return { kind: health.status === "ok" ? "ok" : "degraded", health, at: new Date() };
  } catch {
    return { kind: "unreachable", at: new Date() };
  }
}

function Row({ name, note, up }: { name: string; note: string; up: boolean | null }) {
  const Icon = up === null ? CircleDashed : up ? CheckCircle2 : CircleAlert;
  const tone = up === null ? "text-muted" : up ? "text-success" : "text-warning";
  return (
    <li className="flex items-start justify-between gap-6 border-t border-white/[0.08] py-4 first:border-t-0">
      <div>
        <p className="font-medium text-foreground">{name}</p>
        <p className="mt-1 text-sm text-muted">{note}</p>
      </div>
      <span className={`inline-flex shrink-0 items-center gap-2 text-sm ${tone}`}>
        <Icon className="size-4" aria-hidden />
        {up === null ? "Unknown" : up ? "Operational" : "Down"}
      </span>
    </li>
  );
}

export function StatusView() {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      const next = await check();
      if (!stop) setState(next);
    };
    void tick();
    const id = setInterval(tick, 5000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, []);

  const h = state.kind === "ok" || state.kind === "degraded" ? state.health : null;
  const headline =
    state.kind === "loading" ? "Checking…" : state.kind === "ok" ? "All systems operational" : state.kind === "degraded" ? "Degraded" : "Backend unreachable";
  const detail =
    state.kind === "ok"
      ? "The API, the database and TrueForge all answered."
      : state.kind === "degraded"
        ? h?.db === "down"
          ? "The database is down, so nothing can be served."
          : "TrueForge is down. The console still works, but agents cannot run new cases until it is back."
        : state.kind === "unreachable"
          ? "The backend is asleep or restarting. The free Render plan sleeps after 15 idle minutes, and the first request wakes it, which takes about a minute. This page keeps checking."
          : "Waiting for the first answer.";
  const Icon = state.kind === "ok" ? CheckCircle2 : state.kind === "loading" ? CircleDashed : CircleAlert;
  const tone = state.kind === "ok" ? "text-success" : state.kind === "loading" ? "text-muted" : "text-warning";

  return (
    <div>
      <div className="rounded-lg border border-white/[0.1] p-6" role="status" aria-live="polite">
        <p className={`flex items-center gap-2.5 text-xl font-semibold tracking-[-0.02em] ${tone}`}>
          <Icon className="size-5" aria-hidden />
          {headline}
        </p>
        <p className="mt-2 max-w-[60ch] text-muted">{detail}</p>
        {state.kind !== "loading" && (
          <p className="mt-4 text-sm text-muted">Last checked {state.at.toLocaleTimeString()}. Refreshes every 5 seconds.</p>
        )}
      </div>
      <ul className="mt-6 rounded-lg border border-white/[0.1] px-6">
        <Row name="API" note="The Fastify service behind /api." up={state.kind === "loading" ? null : state.kind !== "unreachable"} />
        <Row name="Database" note="Postgres on Neon. Required for everything." up={h ? h.db === "ok" : null} />
        <Row
          name="TrueForge"
          note={h?.trueforge.latencyMs != null ? `The agent harness. Answered in ${h.trueforge.latencyMs} ms.` : "The agent harness that runs sessions and pauses for approval."}
          up={h ? h.trueforge.status === "ok" : null}
        />
      </ul>
      <p className="mt-6 text-sm text-muted">This is the health of the demo deployment, checked from your browser. It is not an uptime guarantee.</p>
    </div>
  );
}
