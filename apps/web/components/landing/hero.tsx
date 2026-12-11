import Link from "next/link";
import { Container } from "./container";
import { DecisionField } from "./decision-field";
import { glass } from "./glass";
import { GitHubIcon } from "./icons";
import { GITHUB_URL } from "./links";
import { ui } from "./ui";

const capabilities = ["Investigation", "Trace", "Analyze", "Map", "Contain"];

export function Hero() {
  return (
    <section id="top" aria-labelledby="hero-title" className="relative isolate scroll-mt-14 overflow-hidden">
      {/* One soft grey light behind the headline. Glass needs light behind it, so this is the only glow in the header. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[42rem]">
        <div className="absolute left-1/2 top-16 h-[30rem] w-[60rem] max-w-[120%] -translate-x-1/2 rounded-full bg-white/[0.06] blur-[130px]" />
      </div>

      <Container className="flex flex-col items-center pb-10 pt-24 text-center md:pt-28">
        <span
          className={`rounded-full px-4 py-1.5 text-[0.6875rem] font-medium uppercase tracking-[0.28em] text-tint/[0.7] ${glass.pill}`}
        >
          AI agent forensics / 001
        </span>

        <h1
          id="hero-title"
          className="mt-8 text-balance text-5xl font-semibold leading-[1.04] tracking-[-0.045em] sm:text-6xl lg:text-[4.5rem]"
        >
          Every agent decision looks<br className="max-sm:hidden" />{" "}
          normal until you{" "}
          <span className="bg-gradient-to-r from-heading via-heading/80 to-heading/40 bg-clip-text text-transparent">
            look closer.
          </span>
        </h1>

        <p className="mt-7 max-w-[40rem] text-pretty text-base leading-8 text-tint/[0.72] sm:text-lg">
          RogueLens investigates AI agents that go wrong. It finds the change behind the bad decisions, maps what was
          affected, and freezes the agent until a person approves a fix.
        </p>

        <div className="mt-9 flex flex-wrap justify-center gap-3">
          <Link href="/app" className={glass.btnPrimary}>
            Open the console
          </Link>
          <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className={glass.btnGlass}>
            <GitHubIcon className="size-[1.125rem]" />
            View on GitHub
          </a>
          <a href="#investigation" className={glass.btnGlass}>
            <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="currentColor">
              <path d="M8 5.14v13.72L19 12z" />
            </svg>
            Watch an investigation
          </a>
        </div>

        <ul className="mt-20 flex w-full max-w-[60rem] flex-wrap items-center justify-center gap-x-8 gap-y-3 border-t border-white/[0.08] pt-8 text-[0.6875rem] font-medium uppercase tracking-[0.32em] text-tint/[0.7]">
          {capabilities.map((c, i) => (
            <li key={c} className="flex items-center gap-8 max-sm:gap-0">
              {i > 0 && (
                <span aria-hidden="true" className="text-tint/[0.25] max-sm:hidden">
                  ·
                </span>
              )}
              {c}
            </li>
          ))}
        </ul>
      </Container>

      {/* The decision log, in a glass frame. Its logic lives in DecisionField and is unchanged. */}
      <Container className="pb-16 pt-16 lg:pb-24">
        <div className={`overflow-hidden rounded-3xl ${glass.pane}`}>
          <div className={`${ui.panelBar} bg-white/[0.02]`}>
            <span className={`${ui.caption} flex items-center gap-2 text-tint/[0.72]`}>
              <span aria-hidden="true" className="size-1.5 rounded-full bg-success" />
              refund-agent, 72 of 1,284 decisions
            </span>
            <span className={`${ui.caption} text-tint/[0.7] max-sm:hidden`}>Move your cursor across the log</span>
          </div>
          <DecisionField />
        </div>
      </Container>
    </section>
  );
}
