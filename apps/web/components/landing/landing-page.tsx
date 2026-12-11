import { PageColumn } from "./container";
import { Navbar } from "./navbar";
import { Hero } from "./hero";
import { HowItWorks } from "./how-it-works";
import { ChangedLine } from "./changed-line";
import { ApprovalDemo } from "./approval-demo";
import { Footer } from "./footer";

// No backgrounds here. The dot field is mounted once in layout.tsx, behind everything.
export function LandingPage() {
  return (
    <div className="landing relative">
      <Navbar />
      <PageColumn>
        <main id="main" tabIndex={-1} className="scroll-mt-14 outline-none">
          <Hero />
          <ChangedLine />
          <HowItWorks />
          <ApprovalDemo />
        </main>
      </PageColumn>
      <Footer />
    </div>
  );
}
