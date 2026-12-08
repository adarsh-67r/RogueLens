"use client";

import { useEffect, useRef } from "react";
import { makeDecisions, type Decision } from "./decisions";

const decisions = makeDecisions(72);
const LENS = 120; // radius in px

function Rows({ lensed }: { lensed: boolean }) {
  return (
    <ul className="mx-auto grid max-w-[76rem] grid-cols-[repeat(auto-fill,35rem)] justify-center gap-x-12 px-6 py-6 max-sm:grid-cols-[35rem] max-sm:justify-start">
      {decisions.map((d: Decision) => {
        const verdict = lensed && d.bad ? "text-danger" : lensed ? "text-success" : "";
        return (
          <li key={d.id} className="grid grid-cols-[5.5rem_6.5rem_5.5rem_5rem_1fr] whitespace-nowrap leading-7">
            <span className={lensed ? "text-muted" : ""}>{d.id}</span>
            <span className={`text-right tabular-nums pr-4 ${lensed ? "text-foreground" : ""}`}>{d.amount}</span>
            <span className={lensed ? "text-muted" : ""}>{d.order}</span>
            <span className={verdict}>{lensed && d.bad ? "wrong" : "approved"}</span>
            <span className={lensed ? (d.bad ? "text-danger" : "text-subtle") : "invisible"}>{d.reason}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function DecisionField() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let hovering = false;
    let visible = true;
    let frame = 0;

    const place = (x: number, y: number) => {
      el.style.setProperty("--x", `${x}px`);
      el.style.setProperty("--y", `${y}px`);
    };

    // Idle drift so the lens is alive before anyone touches it.
    const drift = (t: number) => {
      if (!hovering && visible) {
        const { width, height } = el.getBoundingClientRect();
        place(width * (0.5 + 0.36 * Math.sin(t * 0.00021)), height * (0.5 + 0.28 * Math.sin(t * 0.00033 + 1)));
      }
      frame = requestAnimationFrame(drift);
    };

    if (reduce) {
      const { width, height } = el.getBoundingClientRect();
      place(width * 0.62, height * 0.42);
    } else {
      frame = requestAnimationFrame(drift);
    }

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      hovering = true;
      const r = el.getBoundingClientRect();
      place(e.clientX - r.left, e.clientY - r.top);
    };
    const onLeave = () => (hovering = false);
    const io = new IntersectionObserver(([entry]) => (visible = entry.isIntersecting));

    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    io.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      io.disconnect();
    };
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="relative h-[30rem] cursor-none overflow-hidden font-mono text-[12.5px] select-none [--x:60%] [--y:45%]"
    >
      <div className="absolute inset-0 text-subtle">
        <Rows lensed={false} />
      </div>
      <div
        className="absolute inset-0 bg-background"
        style={{
          clipPath: `circle(${LENS}px at var(--x) var(--y))`,
          transform: "scale(1.14)",
          transformOrigin: "var(--x) var(--y)",
        }}
      >
        <Rows lensed />
      </div>
      <div
        className="pointer-events-none absolute rounded-full border border-white/25"
        style={{ width: LENS * 2, height: LENS * 2, left: "var(--x)", top: "var(--y)", translate: "-50% -50%" }}
      />
    </div>
  );
}
