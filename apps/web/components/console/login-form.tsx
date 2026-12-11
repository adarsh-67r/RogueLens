"use client";
import { CircleAlert, Eye, EyeOff } from "lucide-react";
import { Button } from "./ui";
import { useState } from "react";
import { api } from "@/lib/api";

const field = "min-h-11 w-full rounded-lg border border-border bg-background px-3 text-data text-foreground outline-none transition-colors placeholder:text-subtle hover:border-white/15 focus:border-accent aria-invalid:border-danger/60";

export function LoginForm({ demoEmail }: { demoEmail: string }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);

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
    <form action={submit} className="flex flex-col gap-5">
      <label className="flex flex-col gap-2 text-label font-medium text-muted">
        Email
        <input name="email" type="email" required autoComplete="username" defaultValue={demoEmail} className={field} />
      </label>
      <div className="flex flex-col gap-2">
        <label htmlFor="password" className="text-label font-medium text-muted">Password</label>
        <div className="relative">
          <input id="password" name="password" type={show ? "text" : "password"} required autoComplete="current-password" autoFocus
            aria-invalid={!!error || undefined} aria-describedby={error ? "login-error" : "password-hint"} className={`${field} pr-11`} />
          <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}
            className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-lg text-subtle hover:text-foreground">
            {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          </button>
        </div>
        {!error && <p id="password-hint" className="text-label text-subtle">For the demo, it is <code className="font-mono text-muted">DEMO_OPERATOR_PASSWORD</code> in <code className="font-mono text-muted">.env</code>.</p>}
      </div>
      {error && (
        <p id="login-error" role="alert" className="-mt-1 flex items-start gap-2 text-data text-danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}
      <Button type="submit" variant="primary" busy={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
    </form>
  );
}
