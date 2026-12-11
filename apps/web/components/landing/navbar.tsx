import Link from "next/link";
import { Container } from "./container";
import { GitHubIcon } from "./icons";
import { GITHUB_URL } from "./links";
import { styles } from "./styles";

export function Navbar() {
  return (
    <header className="sticky top-0 z-50 border-b border-border bg-background">
      <nav aria-label="Primary">
        <Container className="flex h-14 max-w-[1280px] items-center justify-between gap-4">
          <a href="#top" className="text-[0.9375rem] font-semibold tracking-[-0.02em] text-foreground">
            RogueLens
          </a>
          <div className="flex items-center gap-5">
            <a href="#how" className={`${styles.link} max-sm:hidden`}>
              How it works
            </a>
            <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" aria-label="RogueLens on GitHub" className={styles.link}>
              <GitHubIcon className="size-[1.125rem]" />
            </a>
            <a href="/login" className={styles.link}>
              Log in
            </a>
            <Link
              href="/app"
              className="inline-flex h-8 items-center whitespace-nowrap rounded-md bg-foreground px-3.5 text-sm font-medium text-background transition-colors hover:bg-foreground/85"
            >
              Open console
            </Link>
          </div>
        </Container>
      </nav>
    </header>
  );
}
