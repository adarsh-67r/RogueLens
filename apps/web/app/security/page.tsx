import type { Metadata } from "next";
import { InfoPage } from "@/components/site/info-page";
import { SecurityContent } from "@/components/site/security-content";

export const metadata: Metadata = {
  title: "Security · RogueLens",
  description: "How RogueLens keeps a rogue agent from overriding its controls, and where it still falls short.",
};

export default function Page() {
  return (
    <InfoPage
      current="security"
      title="Security"
      lead="How RogueLens keeps an agent, or the model investigating it, from acting without a person, and where it still falls short."
    >
      <SecurityContent />
    </InfoPage>
  );
}
