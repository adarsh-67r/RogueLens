import { Suspense } from "react";
import { ExecutionView } from "@/components/console/execution";
import { Loading } from "@/components/console/ui";

export const metadata = { title: "Execution" };

export default function Page() {
  return <Suspense fallback={<Loading />}><ExecutionView /></Suspense>;
}
