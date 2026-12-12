"use client";
import { CircleAlert, Eye, EyeOff } from "lucide-react";
import { Button } from "./ui";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

const field = "min-h-11 w-full rounded-lg border border-border bg-background px-3 text-data text-foreground outline-none transition-colors placeholder:text-subtle hover:border-white/15 focus:border-accent focus-visible:ring-2 focus-visible:ring-accent/40 aria-invalid:border-danger/60";

export function LoginForm({ demoEmail }: { demoEmail: string }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  // The API offers a one-click demo account only while it runs with DEMO_MODE=true.
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    api<{ enabled: boolean }>("/api/auth/demo").then((d) => setDemo(d.enabled), () => setDemo(false));
  }, []);

  const signIn = async (call: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await call();
      const next = new URLSearchParams(window.location.search).get("next");
      window.location.assign(next?.startsWith("/app") ? next : "/app");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  const submit = (form: FormData) => signIn(() => api("/api/auth/login", { body: { email: form.get("email"), password: form.get("password") } }));

  return (
    <>
    {demo && (
      <div className="mb-6 flex flex-col gap-3 border-b border-border pb-6">
        <Button variant="primary" busy={busy} onClick={() => signIn(() => api("/api/auth/demo", { method: "POST" }))}>Use the demo account</Button>
        <p className="text-label text-subtle text-pretty">Signs you in as the demo operator. Every agent, case and refund here is synthetic.</p>
      </div>
    )}
    <form action={submit} className="flex flex-col gap-5">
      <label className="flex flex-col gap-2 text-label font-medium text-muted">
        Email
        <input name="email" type="email" required autoComplete="username" defaultValue={demoEmail} className={field} />
      </label>
      <div className="flex flex-col gap-2">
        <label htmlFor="password" className="text-label font-medium text-muted">Password</label>
        <div className="relative">
          <input id="password" name="password" type={show ? "text" : "password"} required autoComplete="current-password"
            aria-invalid={!!error || undefined} aria-describedby={error ? "login-error" : demo ? undefined : "password-hint"} className={`${field} pr-11`} />
          <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}
            className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-lg text-subtle hover:text-foreground">
            {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          </button>
        </div>
        {!error && !demo && <p id="password-hint" className="text-label text-subtle">For the demo, it is <code className="font-mono text-muted">DEMO_OPERATOR_PASSWORD</code> in <code className="font-mono text-muted">.env</code>.</p>}
      </div>
      {error && (
        <p id="login-error" role="alert" className="-mt-1 flex items-start gap-2 text-data text-danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}
      <Button type="submit" variant={demo ? "secondary" : "primary"} busy={busy}>{busy ? "Signing in…" : demo ? "Sign in with password" : "Sign in"}</Button>
    </form>
    </>
  );
}
