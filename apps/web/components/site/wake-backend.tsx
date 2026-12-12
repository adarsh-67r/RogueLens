"use client";
import { useEffect } from "react";

// The free-plan backend sleeps when idle: start waking it on the first page a visitor opens, not on the login page.
export function WakeBackend() {
  useEffect(() => {
    fetch("/api/auth/demo", { cache: "no-store" }).catch(() => {});
  }, []);
  return null;
}
