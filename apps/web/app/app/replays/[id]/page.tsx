import { Suspense } from "react";
import { ReplayView } from "@/components/console/replay";
import { Loading } from "@/components/console/ui";

export const metadata = { title: "Replay" };

export default function ReplayPage() {
  return <Suspense fallback={<Loading />}><ReplayView /></Suspense>;
}
