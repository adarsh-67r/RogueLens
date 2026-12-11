import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { LoginForm } from "@/components/console/login-form";
import { Logo } from "@/components/console/ui";
import { DotField } from "@/components/DotField";

export const metadata: Metadata = { title: "Sign in · RogueLens" };

export default function LoginPage() {
  return (
    <main className="console grid min-h-dvh place-items-center px-5 py-12">
      <DotField />
      <div className="w-full max-w-[400px]">
        <Link href="/" className="mb-8 inline-flex items-center gap-2.5 text-title font-medium tracking-tight">
          <Logo className="size-7" />
          RogueLens
        </Link>
        <div className="rounded-2xl border border-border bg-surface/90 p-8 shadow-[0_24px_60px_-24px_rgb(0_0_0/0.8)] backdrop-blur-sm max-sm:p-6">
          <h1 className="text-head font-medium tracking-tight">Sign in to the console</h1>
          <p className="mt-2 mb-7 text-data text-muted text-pretty">
            Freezes, unfreezes and rollbacks wait for a signed-in operator, and each decision is recorded under your name.
          </p>
          <LoginForm demoEmail="operator@demo.roguelens.local" />
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1 text-label text-subtle">
          <Link href="/" className="inline-flex items-center gap-1.5 hover:text-foreground">
            <ArrowLeft className="size-3.5" aria-hidden />
            Back to the site
          </Link>
          <span>Demo workspace, synthetic data only</span>
        </div>
      </div>
    </main>
  );
}
