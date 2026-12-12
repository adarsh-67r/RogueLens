"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

/** Calls the RogueLens API (proxied same-origin by next.config rewrites, so the session cookie flows). */
export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(path, {
    method: init?.method ?? (init?.body ? "POST" : "GET"),
    headers: init?.body ? { "content-type": "application/json" } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
    credentials: "same-origin",
    cache: "no-store",
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // A proxy or a waking host answers with an HTML page, not our JSON envelope.
    throw new ApiError(res.status, "UNREACHABLE", res.ok ? "The API sent an unreadable answer." : `The RogueLens API is unreachable (${res.status}). It may be starting up; try again in a minute.`);
  }
  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined" && !path.startsWith("/api/auth/login")) {
      window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    }
    throw new ApiError(res.status, json?.error?.code ?? "UNKNOWN", json?.error?.message ?? `Request failed (${res.status}).`);
  }
  return json as T;
}

// Last answer per path, so a page opened again shows what it showed before at once and refreshes behind it,
// instead of a skeleton on every navigation. Cleared by a full page load (sign-out reloads the page).
const lastSeen = new Map<string, unknown>();

/** Fetches a path and re-polls it; the console shows backend state only, never optimistic guesses. */
export function usePoll<T>(path: string | null, intervalMs = 3000) {
  const [data, setData] = useState<T | null>(() => (path ? (lastSeen.get(path) as T) ?? null : null));
  const [error, setError] = useState<ApiError | Error | null>(null);
  const seq = useRef(0);
  const startedAt = useRef(0); // when the unanswered request began, 0 when none is out

  const reload = useCallback(async () => {
    if (!path) return;
    const mine = ++seq.current;
    startedAt.current = Date.now();
    try {
      const next = await api<T>(path);
      lastSeen.set(path, next);
      if (mine === seq.current) {
        setData(next);
        setError(null);
      }
    } catch (err) {
      if (mine === seq.current) setError(err as Error);
    } finally {
      if (mine === seq.current) startedAt.current = 0;
    }
  }, [path]);

  useEffect(() => {
    const first = setTimeout(() => void reload(), 0);
    // A slow backend must not collect a queue of identical polls; after 30 s the request counts as lost.
    const tick = () => document.visibilityState === "visible" && Date.now() - startedAt.current > 30_000 && void reload();
    const t = intervalMs ? setInterval(tick, intervalMs) : undefined;
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [reload, intervalMs]);

  return { data, error, reload };
}

export const fmtTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—";
export const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
// Every synthetic order is in INR (fixtures/orders.json), so amounts read in rupees.
export const money = (cents: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(cents / 100);
export const short = (id: string | null | undefined, n = 8) => (id ? id.slice(0, n) : "—");
/** "4 s", "1 min 4 s", "2 h 5 min": durations for people, not stopwatches. */
export function fmtDuration(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 60)} h`;
}
/** Whole rupees for headline figures (₹5,098); money() keeps the paise for tables. */
export const moneyWhole = (cents: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(cents / 100);
/** "3 days ago", "5 h ago": coarse, for lists. */
export function fmtAgo(iso: string | null | undefined) {
  if (!iso) return "—";
  const ms = Date.now() - new Date(iso).getTime();
  const h = Math.round(ms / 3_600_000);
  if (h < 1) return "just now";
  if (h < 36) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}
