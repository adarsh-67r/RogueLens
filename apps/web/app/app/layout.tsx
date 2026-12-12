import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/console/shell";
import { Loading } from "@/components/console/ui";
import { DotField } from "@/components/DotField";

// The template covers child segments only; /app itself takes the default.
export const metadata: Metadata = { title: { template: "%s · RogueLens", default: "Home · RogueLens" } };

// The shell reads the pathname (runtime-only), so it streams in after the prerendered fallback.
export default function ConsoleLayout({ children }: LayoutProps<"/app">) {
  return (
    <div className="console">
      {/* The console keeps the dot field; the landing page has its own vector background. */}
      <DotField />
      <Suspense fallback={<div className="mx-auto max-w-[1120px] px-4 py-10 md:px-10"><Loading /></div>}><AppShell>{children}</AppShell></Suspense>
    </div>
  );
}
