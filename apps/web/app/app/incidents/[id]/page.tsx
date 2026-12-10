import { Suspense } from "react";
import { IncidentView } from "@/components/console/incident";
import { Loading } from "@/components/console/ui";

export const metadata = { title: "Incident" };

export default function IncidentPage() {
  return <Suspense fallback={<Loading />}><IncidentView /></Suspense>;
}
