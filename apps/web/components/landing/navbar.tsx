import Link from "next/link";
import { Logo } from "@/components/console/ui";
import { Container } from "./container";
import { GitHubIcon } from "./icons";
import { GITHUB_URL } from "./links";
import { styles } from "./styles";

export type NavPage = "docs" | "security" | "status";

// Each one is its own page, not a place on the landing page.
const pages: { href: string; label: string; id: NavPage }[] = [
  { href: "/security", label: "Security", id: "security" },
  { href: "/status", label: "Status", id: "status" },
  { href: "/docs", label: "Docs", id: "docs" },
];

// `home` is "" on the landing page (the logo scrolls to the top) and "/" elsewhere (the logo goes back to it).
export function Navbar({ home = "", current }: { home?: string; current?: NavPage }) {
  return (
    <header className="sticky top-0 z-50 border-b border-white/[0.08] bg-background">
      <a href="#main" className="sr-only rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background focus:not-sr-only focus:absolute focus:left-4 focus:top-2.5 focus:z-10">
        Skip to content
      </a>
      <nav aria-label="Primary">
        <Container className="flex h-14 max-w-[1280px] items-center justify-between gap-4">
          <a href={`${home}#top`} className="inline-flex min-h-11 items-center gap-2.5 text-[0.9375rem] font-semibold tracking-[-0.02em] text-foreground">
            <Logo className="size-6" />
            RogueLens
          </a>
          <div className="flex items-center gap-1 max-md:hidden">
            {pages.map((p) => (
              <Link
                key={p.id}
                href={p.href}
                aria-current={current === p.id ? "page" : undefined}
                className={`${styles.link} rounded-md px-3 hover:bg-white/[0.04] ${current === p.id ? "!text-foreground" : ""}`}
              >
                {p.label}
              </Link>
            ))}
          </div>
          <div className="flex items-center gap-4">
            {/* Phones: the three pages fold into one menu. It lives on a page that remounts on navigation, so it closes by itself. */}
            <details className="relative md:hidden">
              <summary className={`${styles.link} cursor-pointer list-none rounded-md px-1 [&::-webkit-details-marker]:hidden`}>Menu</summary>
              <div className="absolute right-0 top-full z-10 mt-2 w-44 rounded-lg border border-white/[0.1] bg-background p-1">
                {pages.map((p) => (
                  <Link
                    key={p.id}
                    href={p.href}
                    aria-current={current === p.id ? "page" : undefined}
                    className={`flex min-h-11 items-center rounded-md px-3 text-sm hover:bg-white/[0.05] ${current === p.id ? "text-foreground" : "text-muted"}`}
                  >
                    {p.label}
                  </Link>
                ))}
              </div>
            </details>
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
