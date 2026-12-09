import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/console/login-form";

export const metadata: Metadata = { title: "Sign in · RogueLens" };

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh place-items-center px-6">
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-8 flex items-center gap-2 text-sm font-semibold tracking-tight">
          <span className="grid size-5 place-items-center rounded bg-foreground text-[10px] font-bold text-background">RL</span>
          RogueLens
        </Link>
        <div className="rounded-lg border border-border bg-surface p-6">
          <h1 className="text-lg font-semibold tracking-tight">Operator sign in</h1>
          <p className="mt-1 mb-6 text-xs text-muted text-pretty">
            Approvals are tied to the operator who signs in. Every freeze, unfreeze and rollback is recorded under your name.
          </p>
          <LoginForm demoEmail="operator@demo.roguelens.local" />
        </div>
        <p className="mt-4 text-center text-[11px] text-subtle">Demo workspace. The password is DEMO_OPERATOR_PASSWORD in .env.</p>
      </div>
    </main>
  );
}
