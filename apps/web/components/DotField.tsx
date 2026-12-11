"use client";

import { useEffect, useRef } from "react";

// Dot field. A dense grid of dots covers the whole page, edge to edge. Every dot drifts slightly on its own.
// Near the cursor, dots brighten, grow and move toward it. Their motion is eased, so the cluster follows the
// cursor smoothly rather than snapping.
const RGB = "165,170,178";
const SPACING_DESKTOP = 32; // px between dots
const SPACING_MOBILE = 26;
const MOUSE_R = 170; // px: how far the cursor reaches
const PULL = 0.4; // how far a dot at the cursor moves toward it (0 to 1)
const IDLE_AMP = 4; // px: how far each dot drifts on its own, even with no cursor
const FOLLOW_MS = 140; // how quickly moving dots catch up with their target
const GLOW_MS = 220; // how quickly brightness rises and falls

interface Dot {
  x: number; // home position
  y: number;
  ox: number; // current displacement from home
  oy: number;
  g: number; // current glow, 0 to 1
  phase: number; // makes each dot drift on its own rhythm
}

export function DotField() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let dpr = 1;
    let w = 0;
    let h = 0;
    let dots: Dot[] = [];
    let pointer: { x: number; y: number } | null = null;
    let clock = 0;
    let last = 0;
    let frame = 0;
    let resizeFrame = 0;

    const build = () => {
      const spacing = w < 640 ? SPACING_MOBILE : SPACING_DESKTOP;
      // One extra column and row on each side, so the grid runs into the corners with no bare margin.
      const cols = Math.ceil(w / spacing) + 2;
      const rows = Math.ceil(h / spacing) + 2;
      const offX = (w - (cols - 1) * spacing) / 2;
      const offY = (h - (rows - 1) * spacing) / 2;
      dots = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          dots.push({
            x: offX + c * spacing,
            y: offY + r * spacing,
            ox: 0,
            oy: 0,
            g: 0,
            phase: Math.random() * Math.PI * 2,
          });
        }
      }
    };

    const update = (dt: number) => {
      const follow = 1 - Math.exp(-dt / FOLLOW_MS);
      const glowEase = 1 - Math.exp(-dt / GLOW_MS);
      for (const d of dots) {
        // Idle drift: a slow, individual wobble around home. It runs even without the mouse.
        const idleX = Math.sin(clock * 0.0012 + d.phase) * IDLE_AMP;
        const idleY = Math.cos(clock * 0.001 + d.phase * 1.3) * IDLE_AMP;

        let tx = idleX;
        let ty = idleY;
        let tg = 0;
        if (pointer) {
          const dist = Math.hypot(d.x - pointer.x, d.y - pointer.y);
          if (dist < MOUSE_R) {
            tg = 1 - dist / MOUSE_R;
            tx += (pointer.x - d.x) * tg * PULL;
            ty += (pointer.y - d.y) * tg * PULL;
          }
        }

        // Ease toward the target, so the cluster trails the cursor instead of jumping with it.
        d.ox += (tx - d.ox) * follow;
        d.oy += (ty - d.oy) * follow;
        d.g += (tg - d.g) * glowEase;
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);

      // Resting dots: one batched path, so thousands of dots cost one fill.
      ctx.fillStyle = `rgba(${RGB},0.06)`;
      ctx.beginPath();
      for (const d of dots) {
        if (d.g > 0.04) continue;
        const x = d.x + d.ox;
        const y = d.y + d.oy;
        ctx.moveTo(x + 1.1, y);
        ctx.arc(x, y, 1.1, 0, Math.PI * 2);
      }
      ctx.fill();

      // Glowing dots near the cursor, drawn one by one.
      for (const d of dots) {
        if (d.g <= 0.04) continue;
        ctx.fillStyle = `rgba(${RGB},${(0.06 + d.g * 0.14).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(d.x + d.ox, d.y + d.oy, 0.9 + d.g * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const step = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      clock = now;
      update(dt);
      draw();
      frame = requestAnimationFrame(step);
    };

    const start = () => {
      if (reduced || frame) return;
      last = performance.now();
      clock = last;
      frame = requestAnimationFrame(step);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };

    const resize = () => {
      resizeFrame = 0;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = document.documentElement.clientWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      build();
      draw();
    };
    const onResize = () => {
      if (!resizeFrame) resizeFrame = requestAnimationFrame(resize);
    };
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === "mouse") pointer = { x: e.clientX, y: e.clientY };
    };
    const onLeave = (e: MouseEvent) => {
      if (!e.relatedTarget) pointer = null;
    };
    const onVisibility = () => (document.hidden ? stop() : start());

    resize();
    if (reduced) {
      draw(); // still frame, no drift and no cursor effect
    } else {
      start();
      window.addEventListener("pointermove", onPointer, { passive: true });
      document.documentElement.addEventListener("mouseout", onLeave);
      document.addEventListener("visibilitychange", onVisibility);
    }
    window.addEventListener("resize", onResize);

    return () => {
      stop();
      cancelAnimationFrame(resizeFrame);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointer);
      document.documentElement.removeEventListener("mouseout", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 h-full w-full" />;
}
