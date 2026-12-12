"use client";
import { useEffect, useState } from "react";
import { DOC_NAV } from "./nav";

const IDS: string[] = DOC_NAV.flatMap((g) => g.items.map((i) => i.id));

/** The contents list. On a wide screen it stays beside the page and marks the section being read; on a phone it folds away. */
export function Toc() {
  const [active, setActive] = useState(IDS[0]);

  useEffect(() => {
    const seen = new Map<string, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.boundingClientRect.top : Infinity);
        // The section nearest the top of the screen wins.
        const top = [...seen].filter(([, y]) => y !== Infinity).sort((a, b) => a[1] - b[1])[0];
        if (top) setActive(top[0]);
      },
      { rootMargin: "-80px 0px -65% 0px" },
    );
    for (const id of IDS) {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, []);

  const list = (
    <nav aria-label="Documentation contents" className="flex flex-col gap-6">
      {DOC_NAV.map((g) => (
        <div key={g.group}>
          <p className="px-3 text-xs font-medium text-subtle">{g.group}</p>
          <ul className="mt-2 flex flex-col">
            {g.items.map((i) => (
              <li key={i.id}>
                <a
                  href={`#${i.id}`}
                  aria-current={active === i.id ? "location" : undefined}
                  className={`flex min-h-9 items-center rounded-md px-3 text-sm transition-colors max-lg:min-h-11 ${active === i.id ? "bg-white/[0.06] text-foreground" : "text-muted hover:bg-white/[0.04] hover:text-foreground"}`}
                >
                  {i.title}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <>
      <details className="rounded-lg border border-white/[0.08] lg:hidden">
        <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-medium text-foreground">On this page</summary>
        <div className="border-t border-white/[0.08] p-2">{list}</div>
      </details>
      <div className="sticky top-20 max-h-[calc(100svh-6rem)] overflow-y-auto [scrollbar-color:rgba(255,255,255,0.15)_transparent] [scrollbar-width:thin] max-lg:hidden">{list}</div>
    </>
  );
}
