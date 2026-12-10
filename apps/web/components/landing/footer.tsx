import type { ReactNode } from "react";
import { Container } from "./container";
import { FooterDiscs } from "./footer-discs";
import { glass } from "./glass";
import { GitHubIcon } from "./icons";
import { GITHUB_URL, LICENSE_URL, TEAM_NAME } from "./links";

const explore = [
  { label: "Why it matters", href: "#why" },
  { label: "How it works", href: "#how" },
  { label: "Replay", href: "#replay" },
];

// Only links that exist for this project. Resources and Connect point at the repository's own pages.
const linkClass = `text-sm text-tint/[0.6] transition-colors duration-200 hover:text-foreground ${glass.focus}`;

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="text-[0.6875rem] font-medium uppercase tracking-[0.16em] text-tint/[0.5]">{title}</h3>
      <ul className="mt-5 space-y-2.5">{children}</ul>
    </div>
  );
}

function ExtLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <li>
      <a href={href} target="_blank" rel="noopener noreferrer" className={linkClass}>
        {children}
      </a>
    </li>
  );
}

export function Footer() {
  return (
    <footer className="relative isolate overflow-hidden">
      <Container className="pb-10 pt-24 md:pt-32">
        {/* The promotional banner, the main highlight of the footer. */}
        <div className="relative isolate overflow-hidden px-6 py-16 text-center sm:px-12 md:py-24">
          <FooterDiscs />

          <h2 className="relative mx-auto max-w-[22ch] text-balance text-4xl font-light leading-[1.08] tracking-[-0.035em] text-foreground sm:text-6xl">
            The future of AI agent accountability{" "}
            <span className="bg-gradient-to-r from-zinc-300 via-zinc-300 to-zinc-300 bg-clip-text text-transparent">
              starts here.
            </span>
          </h2>

          <div className="relative mt-10 flex flex-wrap items-center justify-center gap-5">
            <a
              href="#investigation"
              className={`inline-flex h-10 items-center gap-2 rounded-full border border-zinc-400/40 bg-zinc-900/50 px-5 text-sm text-foreground shadow-[0_0_24px_-8px_rgba(161,161,170,0.5),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl transition-colors duration-200 hover:border-zinc-300/70 ${glass.focus}`}
            >
              View the Demo <span aria-hidden="true">→</span>
            </a>
            <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className={`text-sm text-tint/[0.75] transition-colors hover:text-foreground ${glass.focus}`}>
              Explore on GitHub <span aria-hidden="true">→</span>
            </a>
          </div>
        </div>

        <div className="mt-20 grid gap-12 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1fr] lg:gap-10">
          <div>
            <p className="text-[0.9375rem] font-semibold tracking-[-0.02em] text-foreground">RogueLens</p>
            <p className="mt-4 max-w-[26ch] text-sm leading-6 text-tint/[0.55]">
              AI agent forensics for a more transparent future.
            </p>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`mt-6 inline-flex h-9 items-center gap-2 rounded-full border border-white/[0.14] bg-white/[0.03] px-4 text-sm text-foreground transition-colors hover:border-white/30 hover:bg-white/[0.08] ${glass.focus}`}
            >
              <GitHubIcon className="size-4" />
              Follow on GitHub
            </a>
          </div>

          <Column title="Explore">
            {explore.map((l) => (
              <li key={l.href}>
                <a href={l.href} className={linkClass}>
                  {l.label}
                </a>
              </li>
            ))}
          </Column>

          <Column title="Project">
            <ExtLink href={GITHUB_URL}>GitHub</ExtLink>
            <ExtLink href={LICENSE_URL}>Apache-2.0 license</ExtLink>
            <li className="text-sm text-tint/[0.6]">Runs on TrueForge</li>
          </Column>

          <Column title="Resources">
            <ExtLink href={`${GITHUB_URL}#readme`}>Documentation</ExtLink>
            <ExtLink href={`${GITHUB_URL}/releases`}>Releases</ExtLink>
          </Column>

          <Column title="Connect">
            <ExtLink href={GITHUB_URL}>GitHub</ExtLink>
            <ExtLink href={`${GITHUB_URL}/issues`}>Report an issue</ExtLink>
          </Column>
        </div>

        <div className="mt-20 flex flex-col gap-4 border-t border-white/[0.08] pt-7 text-xs text-tint/[0.45] sm:flex-row sm:items-center sm:justify-between">
          <p>
            © 2026 RogueLens. {TEAM_NAME ? `Built by ${TEAM_NAME} for` : "Built for"} Code Relay 5.0, IIT Bhubaneswar.
            All demo data is synthetic.
          </p>
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="RogueLens on GitHub"
            className={`rounded-full p-1.5 transition-colors hover:text-foreground ${glass.focus}`}
          >
            <GitHubIcon className="size-4" />
          </a>
        </div>
      </Container>
    </footer>
  );
}
