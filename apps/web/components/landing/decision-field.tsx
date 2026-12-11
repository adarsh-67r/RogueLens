"use client";

import { useEffect, useRef } from "react";

type Decision = {
  id: string;
  amount: string;
  order: string;
  bad: boolean;
  reason: string;
};

function makeDecisions(count: number): Decision[] {
  return Array.from({ length: count }, (_, index) => {
    const bad = index % 9 === 3 || index % 11 === 7;

    return {
      id: `DEC-${String(index + 1).padStart(4, "0")}`,
      amount: `₹${((index * 1373) % 25000 + 125).toLocaleString("en-IN")}.00`,
      order: `ORD-${String((index * 7) % 10000).padStart(4, "0")}`,
      bad,
      reason: bad ? "Risk policy mismatch" : "Within policy limits",
    };
  });
}

const decisions = makeDecisions(72);
const LENS = 120; // radius in px

const COLS = "grid-cols-[5rem_5.5rem_5.25rem_4.75rem_1fr] max-sm:grid-cols-[3.9rem_4.4rem_3.9rem_1fr]";

function Header() {
  return (
    <div className="grid border-b border-border bg-white/[0.02] text-xs text-tint/[0.7] lg:grid-cols-2">
      {[0, 1].map((i) => (
        <div key={i} className={`grid ${COLS} gap-x-2 px-5 max-sm:px-3 py-2 ${i === 1 ? "max-lg:hidden lg:border-l lg:border-border" : ""}`}>
          <span>Decision</span>
          <span className="pr-3 text-right">Amount</span>
          <span>Order</span>
          <span>Verdict</span>
          <span className="max-sm:hidden">Reason</span>
        </div>
      ))}
    </div>
  );
}

function Rows({ lensed }: { lensed: boolean }) {
  return (
    <ul className="grid lg:grid-cols-2">
      {decisions.map((d: Decision) => {
        const verdict = lensed && d.bad ? "text-danger" : lensed ? "text-success" : "";
        return (
          <li
            key={d.id}
            className={`grid ${COLS} gap-x-2 whitespace-nowrap border-b border-white/[0.05] px-5 max-sm:px-3 leading-7 lg:odd:border-r lg:odd:border-border`}
          >
            <span className={lensed ? "text-muted" : ""}>{d.id}</span>
            <span className={`pr-3 text-right tabular-nums ${lensed ? "text-foreground" : ""}`}>{d.amount}</span>
            <span className={lensed ? "text-muted" : ""}>{d.order}</span>
            <span className={verdict}>{lensed && d.bad ? "wrong" : "approved"}</span>
            <span className={`truncate max-sm:hidden ${lensed ? (d.bad ? "text-danger" : "text-subtle") : "invisible"}`}>{d.reason}</span>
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
    <div aria-hidden="true" className="font-mono text-[12.5px] select-none">
    <Header />
    <div ref={ref} className="relative h-[clamp(14rem,calc(100svh-30rem),30rem)] cursor-none overflow-hidden [--x:60%] [--y:45%]">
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
    </div>
  );
}
