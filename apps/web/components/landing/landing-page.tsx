import { PageColumn } from "./container";
import { Navbar } from "./navbar";
import { Hero } from "./hero";
import { Problem } from "./problem";
import { HowItWorks } from "./how-it-works";
import { Replay } from "./replay";
import { InvestigationScroll } from "./investigation-scroll";
import { Features } from "./features";
import { Footer } from "./footer";

// No backgrounds here. The particle network is mounted once in layout.tsx, behind everything.
export function LandingPage() {
  return (
    <div className="relative">
      <PageColumn>
        <Navbar />
        <main>
          <Hero />
          <Problem />
          <HowItWorks />
          <Replay />
          <InvestigationScroll />
          <Features />
        </main>
        <Footer />
      </PageColumn>
    </div>
  );
}
