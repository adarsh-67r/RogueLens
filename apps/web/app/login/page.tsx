import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/console/login-form";

export const metadata: Metadata = { title: "Sign in · RogueLens" };

export default function LoginPage() {
  return (
    <main className="console grid min-h-dvh place-items-center px-6">
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-8 inline-block text-title font-medium">
          RogueLens
        </Link>
        <div className="rounded-2xl border border-border bg-surface p-8">
          <h1 className="text-head font-medium tracking-tight">Operator sign in</h1>
          <p className="mt-2 mb-6 text-data text-muted text-pretty">
            Approvals are tied to the operator who signs in. Every freeze, unfreeze and rollback is recorded under your name.
          </p>
          <LoginForm demoEmail="operator@demo.roguelens.local" />
        </div>
        <p className="mt-4 text-center text-label text-subtle">Demo workspace. The password is DEMO_OPERATOR_PASSWORD in .env.</p>
      </div>
    </main>
  );
}
