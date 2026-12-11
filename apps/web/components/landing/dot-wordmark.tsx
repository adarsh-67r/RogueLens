"use client";

import { useEffect, useRef } from "react";

// The product name built from dots, like the page background pulling itself into a word. The dots gather when the
// footer scrolls into view, ripple gently, and scatter from the cursor. A few are red: the rogue ones.
const WORD = "RogueLens";
const REACH = 90; // px: how far the cursor pushes

type Dot = { hx: number; hy: number; x: number; y: number; vx: number; vy: number; rogue: boolean; delay: number };

export function DotWordmark() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let dots: Dot[] = [];
    let w = 0;
    let h = 0;
    let radius = 2;
    let frame = 0;
    let start = 0;
    let pointer: { x: number; y: number } | null = null;
    let visible = false;

    // Draw the word off screen, then keep a dot wherever the letters cover a grid point.
    const build = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      if (!w || !h) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const off = document.createElement("canvas");
      off.width = w;
      off.height = h;
      const o = off.getContext("2d", { willReadFrequently: true })!;
      const family = getComputedStyle(canvas).fontFamily;
      o.font = `700 100px ${family}`;
      const size = Math.min((100 * w * 0.96) / o.measureText(WORD).width, h * 0.95);
      o.font = `700 ${size}px ${family}`;
      o.textAlign = "center";
      o.textBaseline = "middle";
      o.fillText(WORD, w / 2, h / 2);
      const alpha = o.getImageData(0, 0, w, h).data;

      const gap = Math.max(4, Math.round(size / 26));
      radius = gap * 0.32;
      dots = [];
      for (let y = 0; y < h; y += gap) {
        for (let x = 0; x < w; x += gap) {
          if (alpha[(y * w + x) * 4 + 3] < 128) continue;
          dots.push({
            hx: x, hy: y,
            x: reduced ? x : Math.random() * w,
            y: reduced ? y : Math.random() * h * 2 - h / 2,
            vx: 0, vy: 0,
            rogue: Math.random() < 0.025,
            delay: (x / w) * 700,
          });
        }
      }
      start = 0;
      if (reduced) draw(0);
    };

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      for (const d of dots) {
        // A band of light travels across the word.
        const wave = reduced ? 0.5 : Math.max(0, Math.sin(d.hx * 0.008 - t * 0.0018)) ** 6;
        ctx.fillStyle = d.rogue ? "#ff7a76" : `rgba(226,229,235,${0.35 + 0.65 * wave})`;
        ctx.beginPath();
        ctx.arc(d.x, d.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const tick = (t: number) => {
      start ||= t;
      for (const d of dots) {
        if (t - start < d.delay) continue;
        let tx = d.hx;
        let ty = d.hy + Math.sin(t * 0.002 + d.hx * 0.02) * 1.2;
        if (pointer) {
          const dx = d.hx - pointer.x;
          const dy = d.hy - pointer.y;
          const dist = Math.hypot(dx, dy) || 1;
          if (dist < REACH) {
            const push = (1 - dist / REACH) * 46;
            tx += (dx / dist) * push;
            ty += (dy / dist) * push;
          }
        }
        d.vx = (d.vx + (tx - d.x) * 0.045) * 0.82;
        d.vy = (d.vy + (ty - d.y) * 0.045) * 0.82;
        d.x += d.vx;
        d.y += d.vy;
      }
      draw(t);
      frame = visible ? requestAnimationFrame(tick) : 0;
    };

    const move = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const leave = () => (pointer = null);
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !frame && !reduced) frame = requestAnimationFrame(tick);
    });
    const resized = new ResizeObserver(() => build());

    document.fonts.ready.then(() => {
      resized.observe(canvas);
      seen.observe(canvas);
    });
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(frame);
      seen.disconnect();
      resized.disconnect();
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerleave", leave);
    };
  }, []);

  return <canvas ref={ref} role="img" aria-label={WORD} className="block h-[clamp(6rem,22vw,17rem)] w-full touch-pan-y font-sans" />;
}
