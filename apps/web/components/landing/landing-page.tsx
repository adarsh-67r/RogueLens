import { Navbar } from "./navbar";
import { Hero } from "./hero";
import { SignalField } from "./signal-field";
import { Response } from "./response";
import { Evidence } from "./evidence";
import { GuardApi } from "./guard-api";
import { Footer } from "./footer";

// One incident, told top to bottom: the hero's stream opens it, the pinned console works it, the evidence
// backs it, the API extends it. The page sits on a drawn frame: two rails down the page column, and a seam
// with crosshairs between sections.
export function LandingPage() {
  return (
    <div className="landing relative">
      <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-1/2 z-0 w-full max-w-[1280px] -translate-x-1/2 border-x border-white/[0.07] max-lg:hidden" />
      <Navbar />
      <main id="main" tabIndex={-1} className="relative scroll-mt-14 outline-none">
        <Hero />
        <Seam />
        <SignalField />
        <Seam />
        <Response />
        <Seam />
        <Evidence />
        <Seam />
        <GuardApi />
      </main>
      <Footer />
    </div>
  );
}

function Seam() {
  return (
    <div aria-hidden="true" className="h-px bg-white/[0.07]">
      <div className="relative mx-auto h-px max-w-[1280px] max-lg:hidden">
        <span className="cross left-0 top-0" />
        <span className="cross left-full top-0" />
      </div>
    </div>
  );
}
