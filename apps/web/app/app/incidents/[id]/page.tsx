import { Suspense } from "react";
import { IncidentView } from "@/components/console/incident";
import { Loading } from "@/components/console/ui";

export default function IncidentPage() {
  return <Suspense fallback={<Loading />}><IncidentView /></Suspense>;
}
