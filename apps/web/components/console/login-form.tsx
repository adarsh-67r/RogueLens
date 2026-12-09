"use client";
import { useState } from "react";
import { api } from "@/lib/api";

export function LoginForm({ demoEmail }: { demoEmail: string }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (form: FormData) => {
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/login", { body: { email: form.get("email"), password: form.get("password") } });
      const next = new URLSearchParams(window.location.search).get("next");
      window.location.assign(next?.startsWith("/app") ? next : "/app");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <form action={submit} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-xs text-muted">
        Email
        <input name="email" type="email" required autoComplete="username" defaultValue={demoEmail}
          className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent" />
      </label>
      <label className="flex flex-col gap-1.5 text-xs text-muted">
        Password
        <input name="password" type="password" required autoComplete="current-password" autoFocus
          className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent" />
      </label>
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      <button disabled={busy} className="mt-1 rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background hover:bg-white/85">
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
