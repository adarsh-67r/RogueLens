import Link from "next/link";
import { Container } from "./container";
import { DecisionField } from "./decision-field";
import { GitHubIcon } from "./icons";
import { GITHUB_URL } from "./links";
import { styles } from "./styles";

export function Hero() {
  return (
    <section id="top" aria-labelledby="hero-title" className="flex min-h-[calc(100svh-3.5rem)] scroll-mt-14 items-center py-8">
      <Container>
        <div data-enter className="flex flex-col items-center text-center">
          <h1
            id="hero-title"
            className="min-w-0 text-balance break-words text-[2.5rem] font-semibold leading-[1.08] tracking-[-0.04em] sm:text-5xl lg:text-[3.5rem]"
          >
            Find out why your agent went rogue.
          </h1>

          <p className="mt-4 max-w-[34rem] text-pretty text-lg leading-8 text-muted">
            RogueLens traces bad decisions to their cause and asks before freezing anything.
          </p>

          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link href="/app" className={styles.btnPrimary}>
              Open the console
            </Link>
            <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className={styles.btnSecondary}>
              <GitHubIcon className="size-[1.125rem]" />
              View on GitHub
            </a>
          </div>

          <div className="panel mt-10 w-full overflow-hidden text-left">
            <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-3 text-xs text-muted">
              <span>refund-agent, 72 of 1,284 decisions</span>
              <span className="max-sm:hidden">Move your cursor across the log</span>
            </div>
            <DecisionField />
          </div>
        </div>
      </Container>
    </section>
  );
}
