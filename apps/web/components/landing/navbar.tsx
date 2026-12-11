import Link from "next/link";
import { Logo } from "@/components/console/ui";
import { Container } from "./container";
import { GitHubIcon } from "./icons";
import { GITHUB_URL } from "./links";
import { styles } from "./styles";

const sections = [
  { href: "#response", label: "Response" },
  { href: "#evidence", label: "Evidence" },
  { href: "#api", label: "API" },
];

export function Navbar() {
  return (
    <header className="sticky top-0 z-50 border-b border-white/[0.08] bg-background">
      <a href="#main" className="sr-only rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background focus:not-sr-only focus:absolute focus:left-4 focus:top-2.5 focus:z-10">
        Skip to content
      </a>
      <nav aria-label="Primary">
        <Container className="flex h-14 max-w-[1280px] items-center justify-between gap-4">
          <a href="#top" className="inline-flex min-h-11 items-center gap-2.5 text-[0.9375rem] font-semibold tracking-[-0.02em] text-foreground">
            <Logo className="size-6" />
            RogueLens
          </a>
          <div className="flex items-center gap-1 max-md:hidden">
            {sections.map((s) => (
              <a key={s.href} href={s.href} className={`${styles.link} rounded-md px-3 hover:bg-white/[0.04]`}>
                {s.label}
              </a>
            ))}
          </div>
          <div className="flex items-center gap-4">
            <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" aria-label="RogueLens on GitHub" className={styles.link}>
              <GitHubIcon className="size-[1.125rem]" />
            </a>
            <a href="/login" className={`${styles.link} max-sm:!hidden`}>
              Log in
            </a>
            <Link
              href="/app"
              className="inline-flex h-9 items-center whitespace-nowrap rounded bg-foreground px-3.5 text-sm font-medium text-background transition-colors hover:bg-foreground/85"
            >
              Open console
            </Link>
          </div>
        </Container>
      </nav>
    </header>
  );
}
