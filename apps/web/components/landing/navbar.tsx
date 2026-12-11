"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Container } from "./container";
import { glass } from "./glass";
import { GitHubIcon, MenuIcon } from "./icons";
import { GITHUB_URL } from "./links";

const links = [
  { label: "Why it matters", id: "why" },
  { label: "How it works", id: "how" },
  { label: "Replay", id: "replay" },
];

// Page sections in order, and which nav link each one belongs to.
const spy: Array<[sectionId: string, navId: string | null]> = [
  ["why", "why"],
  ["how", "how"],
  ["replay", "replay"],
  ["investigation", null],
  ["features", null],
];

export function Navbar() {
  const [active, setActive] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      let current: string | null = null;
      for (const [sectionId, navId] of spy) {
        const el = document.getElementById(sectionId);
        if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.35) current = navId;
      }
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const linkClass = (id: string) =>
    `rounded-full px-3 py-1.5 text-sm transition-colors duration-200 ${glass.focus} ${
      active === id ? "text-foreground" : "text-tint/[0.72] hover:text-foreground"
    }`;

  return (
    // The outer bar stays h-14 (56px). The sticky investigation section and the scroll-mt-14 offsets depend on it.
    <header className="sticky top-0 z-50 h-14">
      <nav aria-label="Primary" className="h-full">
        <Container className="flex h-full items-center justify-center">
          <div
            className={`flex h-11 w-full max-w-[64rem] items-center justify-between gap-4 rounded-full pl-5 pr-1.5 lg:grid lg:grid-cols-[1fr_auto_1fr] ${glass.pill}`}
          >
            <a
              href="#top"
              className={`shrink-0 text-[0.9375rem] font-semibold tracking-[-0.02em] text-foreground ${glass.focus}`}
            >
              RogueLens
            </a>

            <ul className="hidden items-center justify-center gap-0.5 lg:flex">
              {links.map((l) => (
                <li key={l.id}>
                  <a href={`#${l.id}`} aria-current={active === l.id ? "location" : undefined} className={linkClass(l.id)}>
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>

            <div className="flex items-center gap-2 lg:justify-self-end">
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="RogueLens on GitHub"
                className={`hidden rounded-full p-1.5 text-tint/[0.7] transition-colors duration-200 hover:text-foreground sm:block ${glass.focus}`}
              >
                <GitHubIcon className="size-[1.125rem]" />
              </a>
              <a
                href="/login"
                className={`hidden h-8 items-center rounded-full px-3 text-sm text-tint/[0.78] transition-colors duration-200 hover:text-foreground sm:inline-flex ${glass.focus}`}
              >
                Log in
              </a>
              <Link
                href="/app"
                className={`inline-flex h-8 items-center rounded-full bg-white px-4 text-sm font-medium text-[#09090b] shadow-[0_0_20px_-4px_rgba(255,255,255,0.4)] transition-colors duration-200 hover:bg-white/90 ${glass.focus}`}
              >
                Open console
              </Link>
              <button
                type="button"
                aria-expanded={open}
                aria-controls="mobile-menu"
                aria-label={open ? "Close menu" : "Open menu"}
                onClick={() => setOpen((v) => !v)}
                className={`-mr-1 grid size-9 place-items-center rounded-full text-tint/70 transition-colors hover:text-foreground lg:hidden ${glass.focus}`}
              >
                <MenuIcon open={open} />
              </button>
            </div>
          </div>
        </Container>
      </nav>

      {open && (
        <div id="mobile-menu" className="absolute inset-x-0 top-full px-4 pt-2 sm:px-6 lg:hidden">
          <div className={`rounded-3xl p-2 ${glass.pane}`}>
            <ul>
              {links.map((l) => (
                <li key={l.id}>
                  <a
                    href={`#${l.id}`}
                    onClick={() => setOpen(false)}
                    aria-current={active === l.id ? "location" : undefined}
                    className={`flex items-center justify-between rounded-2xl px-4 py-3.5 text-base transition-colors ${
                      active === l.id ? "bg-white/[0.08] text-foreground" : "text-tint/[0.68] hover:text-foreground"
                    }`}
                  >
                    {l.label}
                    {active === l.id && <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />}
                  </a>
                </li>
              ))}
              <li>
                <a
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2.5 rounded-2xl px-4 py-3.5 text-base text-tint/[0.68] hover:text-foreground"
                >
                  <GitHubIcon className="size-[1.125rem]" />
                  GitHub
                </a>
              </li>
              <li>
                <a href="/login" className="flex items-center rounded-2xl px-4 py-3.5 text-base text-tint/[0.68] hover:text-foreground">
                  Log in
                </a>
              </li>
            </ul>
          </div>
        </div>
      )}
    </header>
  );
}
