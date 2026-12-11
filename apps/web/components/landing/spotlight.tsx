"use client";

import type { ReactNode } from "react";

// A soft light that follows the pointer across a panel. Adapted from the "Spotlight" component on 21st.dev
// (https://21st.dev/@kevingirelli/components/spotlight), without its Radix and class-merge dependencies.
export function Spotlight({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={`group relative isolate overflow-hidden ${className}`}
      onPointerMove={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty("--sx", `${e.clientX - box.left}px`);
        e.currentTarget.style.setProperty("--sy", `${e.clientY - box.top}px`);
      }}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 opacity-0 transition-opacity duration-300 group-hover:opacity-100 bg-[radial-gradient(360px_circle_at_var(--sx)_var(--sy),color-mix(in_oklab,var(--color-foreground)_7%,transparent),transparent_70%)]"
      />
      {children}
    </div>
  );
}
