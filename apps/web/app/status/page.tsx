import type { Metadata } from "next";
import { InfoPage } from "@/components/site/info-page";
import { StatusView } from "@/components/site/status-view";

export const metadata: Metadata = {
  title: "Status · RogueLens",
  description: "Live health of the RogueLens demo: the API, the database and TrueForge.",
};

export default function Page() {
  return (
    <InfoPage current="status" title="Status" lead="Live health of the demo deployment, straight from the API's health check.">
      <StatusView />
    </InfoPage>
  );
}
