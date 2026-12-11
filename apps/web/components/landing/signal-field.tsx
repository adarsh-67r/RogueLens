"use client";

import { useEffect, useRef, useState } from "react";
import { Container } from "./container";
import { SectionHead } from "./section-head";

// A terminal-style field of log noise with the 38 fixture cases set into it as glyphs. Two of them, the
// GOLD refunds that skipped the policy check (the same two as in the hero), are red. When the field first
// comes into view, a bracket locks onto each and a hairline runs down to the label. The cursor scrambles the
// noise near it and shows the case id of any glyph it passes.
const NOISE = [" ", " ", " ", " ", "·", "·", ".", ":", "-"];
const CASES = 38;
const BAD = [19, 23];
const REACH = 110;
const LOCK_MS = 900;
const LINE_MS = 500;

type Glyph = { col: number; row: number; id: number; bad: boolean };

// Small seeded generator, so the field looks the same on every visit.
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function placeGlyphs(cols: number, rows: number): Glyph[] {
  const rand = rng(7);
  const fixed: Glyph[] = [
    { col: Math.round(cols * 0.56), row: Math.round(rows * 0.36), id: BAD[0], bad: true },
    { col: Math.round(cols * 0.7), row: Math.round(rows * 0.64), id: BAD[1], bad: true },
  ];
  const glyphs = [...fixed];
  const ids = Array.from({ length: CASES }, (_, i) => i + 1).filter((i) => !BAD.includes(i));
  let guard = 0;
  while (ids.length && guard++ < 5000) {
    const col = 2 + Math.floor(rand() * (cols - 4));
    const row = 1 + Math.floor(rand() * (rows - 2));
    if (glyphs.every((g) => Math.abs(g.col - col) > 4 || Math.abs(g.row - row) > 2)) glyphs.push({ col, row, id: ids.shift()!, bad: false });
  }
  return glyphs;
}

const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
const caseId = (n: number) => `case_${String(n).padStart(3, "0")}`;

export function SignalField() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [label, setLabel] = useState<{ x: number; shown: boolean }>({ x: 0, shown: false });

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, cw = 14, ch = 22, cols = 0, rows = 0;
    let noise: string[] = [];
    let glyphs: Glyph[] = [];
    let pointer: { x: number; y: number } | null = null;
    let visible = false;
    let lockStart = still ? -Infinity : 0; // 0: not started yet
    let frame = 0, lastFlicker = 0, lastDrift = 0;
    let labelShown = still;

    const build = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const small = w < 640;
      cw = small ? 11 : 14;
      ch = small ? 18 : 22;
      cols = Math.floor(w / cw);
      rows = Math.floor(h / ch);
      noise = Array.from({ length: cols * rows }, () => NOISE[Math.floor(Math.random() * NOISE.length)]);
      glyphs = placeGlyphs(cols, rows);
      ctx.font = `${small ? 11 : 13}px ${getComputedStyle(canvas).fontFamily}`;
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      setLabel((l) => ({ ...l, x: (glyphs[0].col + 0.5) * cw }));
      draw(performance.now());
    };

    const cx = (col: number) => (col + 0.5) * cw;
    const cy = (row: number) => (row + 0.5) * ch;

    const bracket = (x: number, y: number, half: number, alpha: number) => {
      const arm = Math.max(5, half * 0.45);
      ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const px = Math.round(x + sx * half) + 0.5;
        const py = Math.round(y + sy * half) + 0.5;
        ctx.moveTo(px - sx * arm, py);
        ctx.lineTo(px, py);
        ctx.lineTo(px, py - sy * arm);
      }
      ctx.stroke();
    };

    const draw = (now: number) => {
      ctx.clearRect(0, 0, w, h);
      // Noise, with a scrambled, brighter wake around the cursor.
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          let ch0 = noise[r * cols + c];
          let a = 0.13;
          if (pointer) {
            const d = Math.hypot(cx(c) - pointer.x, cy(r) - pointer.y);
            if (d < REACH) {
              const k = 1 - d / REACH;
              a += k * 0.45;
              if (Math.random() < k * 0.5) ch0 = NOISE[4 + Math.floor(Math.random() * 5)];
            }
          }
          if (ch0 === " ") continue;
          ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
          ctx.fillText(ch0, cx(c), cy(r));
        }
      }
      // The cases. Their cells are cleared first so they read against the noise.
      for (const g of glyphs) {
        const x = cx(g.col), y = cy(g.row);
        ctx.clearRect(x - cw, y - ch / 2, cw * 2, ch);
        ctx.fillStyle = g.bad ? "#ff7a76" : "rgba(255,255,255,0.6)";
        if (g.bad) {
          const base = ctx.font;
          ctx.font = base.replace(/\d+px/, (m) => `600 ${parseInt(m) + 5}px`);
          ctx.fillText("×", x, y);
          ctx.font = base;
        } else ctx.fillText("+", x, y);
        if (pointer && Math.hypot(x - pointer.x, y - pointer.y) < REACH) {
          ctx.textAlign = "left";
          ctx.fillStyle = g.bad ? "#ff7a76" : "rgba(255,255,255,0.75)";
          ctx.fillText(caseId(g.id), x + cw, y);
          ctx.textAlign = "center";
        }
      }
      // Lock-on: brackets close in on the two red cases, then hairlines run down to the label.
      if (lockStart && now >= lockStart) {
        const t = still ? 1 : ease((now - lockStart) / LOCK_MS);
        const tl = still ? 1 : ease((now - lockStart - LOCK_MS) / LINE_MS);
        for (const g of glyphs.filter((x) => x.bad)) {
          const x = cx(g.col), y = cy(g.row);
          const half = ch * 0.8 + (1 - t) * ch * 5;
          bracket(x, y, half, 0.25 + t * 0.6);
          if (tl > 0) {
            const top = y + ch * 0.8;
            ctx.strokeStyle = "rgba(255,122,118,0.55)";
            ctx.beginPath();
            ctx.moveTo(Math.round(x) + 0.5, top);
            ctx.lineTo(Math.round(x) + 0.5, top + (h - top) * tl);
            ctx.stroke();
          }
        }
        if (!labelShown && tl >= 1) {
          labelShown = true;
          setLabel((l) => ({ ...l, shown: true }));
        }
      }
    };

    const tick = (now: number) => {
      frame = 0;
      if (!visible) return;
      if (document.documentElement.dataset.motion !== "paused") {
        if (now - lastFlicker > 120) {
          lastFlicker = now;
          for (let i = 0; i < noise.length * 0.03; i++) noise[Math.floor(Math.random() * noise.length)] = NOISE[Math.floor(Math.random() * NOISE.length)];
        }
        if (now - lastDrift > 450) {
          lastDrift = now;
          // The log drifts left one cell; a fresh column enters on the right.
          for (let r = 0; r < rows; r++) {
            const row = noise.slice(r * cols + 1, (r + 1) * cols);
            row.push(NOISE[Math.floor(Math.random() * NOISE.length)]);
            noise.splice(r * cols, cols, ...row);
          }
        }
        draw(now);
      }
      frame = requestAnimationFrame(tick);
    };

    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !lockStart) lockStart = performance.now() + 600;
      if (visible && !still && !frame) frame = requestAnimationFrame(tick);
    });
    const resized = new ResizeObserver(build);
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const r = canvas.getBoundingClientRect();
      pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const leave = () => (pointer = null);

    document.fonts.ready.then(() => {
      resized.observe(canvas);
      seen.observe(canvas);
    });
    if (!still) {
      canvas.addEventListener("pointermove", move);
      canvas.addEventListener("pointerleave", leave);
    }
    return () => {
      cancelAnimationFrame(frame);
      seen.disconnect();
      resized.disconnect();
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerleave", leave);
    };
  }, []);

  return (
    <section aria-labelledby="signal-title" className="flex min-h-[100svh] items-center py-20">
      <Container className="max-w-[1280px]">
        <SectionHead id="signal-title" label="Signal" title="Two bad refunds in a stream of decisions." detail="The incident opens on the second one." />
        <div className="frame-in relative mt-12">
          <span aria-hidden="true" className="corners" />
          <div className="frame overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-2.5 font-mono text-xs text-subtle">
              <span>refund-agent v2 · 38 cases</span>
              <span className="max-sm:hidden">move the cursor across the log</span>
            </div>
            <canvas ref={canvasRef} aria-hidden="true" className="block h-[24rem] w-full font-mono max-sm:h-[20rem]" />
          </div>
        </div>
        <div className="relative mt-4 min-h-12">
          <p
            className={`font-mono text-[13px] text-danger transition-opacity duration-500 sm:absolute sm:whitespace-nowrap ${label.shown ? "opacity-100" : "opacity-0"}`}
            style={{ left: `clamp(0px, ${label.x - 6}px, calc(100% - 30rem))` }}
          >
            case_019 · case_023 · refunded without check_refund_policy
          </p>
        </div>
      </Container>
    </section>
  );
}
