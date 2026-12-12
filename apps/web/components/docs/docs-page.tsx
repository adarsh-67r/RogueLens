import { Container } from "@/components/landing/container";
import { Footer } from "@/components/landing/footer";
import { Navbar } from "@/components/landing/navbar";
import { StartSections } from "./content-start";
import { HowSections } from "./content-how";
import { RefSections } from "./content-ref";
import { Toc } from "./toc";

// Wears the landing page's `.landing` scope so it shares its tokens: flat graphite, hairlines, no glow.
export function DocsPage() {
  return (
    <div className="landing relative">
      <Navbar home="/" current="docs" />
      <main id="main" tabIndex={-1} className="relative scroll-mt-14 outline-none">
        <Container className="max-w-[1280px] pb-28 pt-14 sm:pt-20">
          <header className="max-w-[40rem]">
            <h1 className="text-balance text-[2.5rem] font-semibold leading-[1.04] tracking-[-0.04em] sm:text-5xl">Documentation</h1>
            <p className="mt-5 text-pretty text-lg leading-8 text-muted">
              How RogueLens finds why an AI agent went wrong, asks a person before it acts, and proves the fix. Start with what it does, or
              jump to how to run it.
            </p>
          </header>
          <div className="mt-12 grid gap-10 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-20">
            <aside aria-label="Contents">
              <Toc />
            </aside>
            <div className="flex min-w-0 max-w-[46rem] flex-col gap-14">
              <StartSections />
              <HowSections />
              <RefSections />
            </div>
          </div>
        </Container>
      </main>
      <Footer />
    </div>
  );
}
