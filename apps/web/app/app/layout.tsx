import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/console/shell";
import { Loading } from "@/components/console/ui";

export const metadata: Metadata = { title: "RogueLens console" };

// The shell reads the pathname (runtime-only), so it streams in after the prerendered fallback.
export default function ConsoleLayout({ children }: LayoutProps<"/app">) {
  return <Suspense fallback={<Loading />}><AppShell>{children}</AppShell></Suspense>;
}
