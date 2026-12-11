import Link from "next/link";
import { Container } from "./container";
import { DecisionField } from "./decision-field";
import { GitHubIcon } from "./icons";
import { GITHUB_URL } from "./links";
import { styles } from "./styles";

export function Hero() {
  return (
    <section id="top" aria-labelledby="hero-title" className="scroll-mt-14">
      <Container className="flex flex-col items-center pt-20 text-center md:pt-24">
        <h1
          id="hero-title"
          className="max-w-[18ch] text-balance text-5xl font-semibold leading-[1.04] tracking-[-0.045em] sm:text-6xl lg:text-[4.5rem]"
        >
          Every agent decision looks normal until you look closer.
        </h1>

        <p className="mt-6 max-w-[34rem] text-pretty text-lg leading-8 text-muted">
          RogueLens finds why an AI agent went wrong, and freezes the risky tool until you approve a fix.
        </p>

        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/app" className={styles.btnPrimary}>
            Open the console
          </Link>
          <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className={styles.btnSecondary}>
            <GitHubIcon className="size-[1.125rem]" />
            View on GitHub
          </a>
        </div>
      </Container>

      <Container className="pt-16">
        <div className="overflow-hidden rounded-xl border border-border bg-background">
          <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-3 text-xs text-muted">
            <span>refund-agent, 72 of 1,284 decisions</span>
            <span className="max-sm:hidden">Move your cursor across the log</span>
          </div>
          <DecisionField />
        </div>
      </Container>
    </section>
  );
}
