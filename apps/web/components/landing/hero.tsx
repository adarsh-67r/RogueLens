import Link from "next/link";
import { Container } from "./container";
import { GitHubIcon } from "./icons";
import { GITHUB_URL } from "./links";
import { LiveStream } from "./live-stream";
import { styles } from "./styles";
import { TraceField } from "./trace-field";

export function Hero() {
  return (
    <section id="top" aria-labelledby="hero-title" className="relative flex min-h-[calc(100svh-3.5rem)] scroll-mt-14 flex-col justify-center overflow-hidden pb-20 pt-28">
      <TraceField />
      <Container className="relative max-w-[1280px]" >
        <div data-enter className="flex flex-col items-center text-center">
          <p className="inline-flex items-center gap-2 rounded border border-white/[0.08] bg-background px-3 py-1 text-[13px] text-muted">
            <span className="size-1.5 rounded-full bg-danger" />
            Incident response for AI agents
          </p>
          <h1
            id="hero-title"
            className="mt-6 max-w-[16ch] text-balance text-[2.5rem] font-semibold leading-[1.02] tracking-[-0.045em] sm:text-6xl lg:text-[4.25rem]"
          >
            Find out why your agent went rogue.
          </h1>
          <p className="mt-5 max-w-[36rem] text-pretty text-lg leading-8 text-muted">
            RogueLens finds the prompt or tool change behind an agent&apos;s bad decisions, then freezes the risky tool once
            you approve.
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
          <div className="relative mt-20 w-full">
            <span aria-hidden="true" className="corners" />
            <LiveStream />
          </div>
        </div>
      </Container>
    </section>
  );
}
