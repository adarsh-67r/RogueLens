import type { CSSProperties } from "react";

// Behind the hero: a bank of flat signal lines, one per agent run, with a pulse running along each.
const W = 1600;
const ROWS = 11;
const GAP = 44;
const H = ROWS * GAP + 40;

export function TraceField() {
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none absolute inset-x-0 top-0 h-[34rem] w-full [mask-image:linear-gradient(to_bottom,black_30%,transparent),linear-gradient(to_right,transparent,black_8%,black_92%,transparent)] [mask-composite:intersect]"
    >
      {/* Pulses run only beside the headline, never through it. */}
      <defs>
        <linearGradient id="trace-sides" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.24" stopColor="#fff" />
          <stop offset="0.34" stopColor="#000" />
          <stop offset="0.66" stopColor="#000" />
          <stop offset="0.76" stopColor="#fff" />
          <stop offset="1" stopColor="#fff" />
        </linearGradient>
        <mask id="trace-mask" maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
          <rect width={W} height={H} fill="url(#trace-sides)" />
        </mask>
      </defs>
      {Array.from({ length: ROWS }, (_, i) => {
        const y = 20 + i * GAP;
        return (
          <g key={i} mask="url(#trace-mask)">
            <path d={`M0 ${y} H${W}`} stroke="rgb(255 255 255 / 0.06)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            <path
              d={`M0 ${y} H${W}`}
              stroke="rgb(255 255 255 / 0.5)"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
              className="trace-pulse"
              style={{ "--d": `${-((i * 1.37) % 6)}s` } as CSSProperties}
            />
          </g>
        );
      })}
    </svg>
  );
}
