import { Suspense } from "react";
import { AgentView } from "@/components/console/agent";
import { Loading } from "@/components/console/ui";

export const metadata = { title: "Agent" };

export default function Page() {
  return <Suspense fallback={<Loading />}><AgentView /></Suspense>;
}
