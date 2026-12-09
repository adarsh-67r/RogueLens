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
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined" && !path.startsWith("/api/auth/login")) {
      window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    }
    throw new ApiError(res.status, json?.error?.code ?? "UNKNOWN", json?.error?.message ?? `Request failed (${res.status}).`);
  }
  return json as T;
}

/** Fetches a path and re-polls it; the console shows backend state only, never optimistic guesses. */
export function usePoll<T>(path: string | null, intervalMs = 3000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | Error | null>(null);
  const seq = useRef(0);

  const reload = useCallback(async () => {
    if (!path) return;
    const mine = ++seq.current;
    try {
      const next = await api<T>(path);
      if (mine === seq.current) {
        setData(next);
        setError(null);
      }
    } catch (err) {
      if (mine === seq.current) setError(err as Error);
    }
  }, [path]);

  useEffect(() => {
    const first = setTimeout(() => void reload(), 0);
    const t = intervalMs ? setInterval(() => document.visibilityState === "visible" && void reload(), intervalMs) : undefined;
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
