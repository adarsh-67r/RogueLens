import { PageColumn } from "./container";
import { Navbar } from "./navbar";
import { Hero } from "./hero";
import { HowItWorks } from "./how-it-works";
import { Footer } from "./footer";

// No backgrounds here. The dot field is mounted once in layout.tsx, behind everything.
export function LandingPage() {
  return (
    <div className="relative">
      <Navbar />
      <PageColumn>
        <main>
          <Hero />
          <HowItWorks />
        </main>
      </PageColumn>
      <Footer />
    </div>
  );
}
