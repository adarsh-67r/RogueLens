import type { Metadata } from "next";
import { DocsPage } from "@/components/docs/docs-page";

export const metadata: Metadata = {
  title: "Documentation · RogueLens",
  description: "How RogueLens detects, investigates, contains and verifies a rogue AI agent, and how to run, call and deploy it.",
};

export default function Page() {
  return <DocsPage />;
}
