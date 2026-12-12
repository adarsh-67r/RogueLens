import type { ReactNode } from "react";
import { Container } from "@/components/landing/container";
import { Footer } from "@/components/landing/footer";
import { type NavPage, Navbar } from "@/components/landing/navbar";

// A single-column page in the landing page's scope: navbar, a title and one sentence, the content, the footer.
export function InfoPage({ current, title, lead, children }: { current: NavPage; title: string; lead: string; children: ReactNode }) {
  return (
    <div className="landing relative">
      <Navbar home="/" current={current} />
      <main id="main" tabIndex={-1} className="relative scroll-mt-14 outline-none">
        <Container className="max-w-[1280px] pb-28 pt-14 sm:pt-20">
          <header className="max-w-[40rem]">
            <h1 className="text-balance text-[2.5rem] font-semibold leading-[1.04] tracking-[-0.04em] sm:text-5xl">{title}</h1>
            <p className="mt-5 text-pretty text-lg leading-8 text-muted">{lead}</p>
          </header>
          <div className="mt-12 flex max-w-[46rem] flex-col gap-14">{children}</div>
        </Container>
      </main>
      <Footer />
    </div>
  );
}
