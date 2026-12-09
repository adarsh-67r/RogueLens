import type { Metadata } from "next";
import { AppShell } from "@/components/console/shell";

export const metadata: Metadata = { title: "RogueLens console" };

export default function ConsoleLayout({ children }: LayoutProps<"/app">) {
  return <AppShell>{children}</AppShell>;
}
