// Shared design tokens for the landing page: one place for the type scale, surfaces and section rhythm.
// Components import from here instead of repeating long class strings, so a design change is a one-line edit.
//
// Text colour is expressed as white at a fixed opacity on purpose. On the near-black page background these
// give predictable contrast (body ~7:1, captions ~5:1), whatever the --muted / --subtle tokens are set to.
//
// Radius scale (kept small on purpose): rounded-md 6px = buttons, tiles, chips. rounded-lg 8px = every panel.

export const ui = {
  // ---- Rhythm -------------------------------------------------------------------------------------
  sectionY: "py-16 md:py-24 lg:py-28",
  // Two-column split used by Demo story, Safety and Audience so their headings line up down the page.
  split: "grid gap-10 lg:grid-cols-[1fr_1.7fr] lg:gap-20",
  // Gap between a section heading block and the content under it.
  contentGap: "mt-10 md:mt-14",

  // ---- Type scale ---------------------------------------------------------------------------------
  // h1 40 / 60 / 72 px, h2 30 / 36 / 40 px, h3 16 px, body 15 px, caption 12 px.
  h1: "text-balance text-[2.5rem] font-[550] leading-[1.03] tracking-[-0.045em] sm:text-6xl lg:text-[4.5rem]",
  display: "text-balance text-4xl font-[550] leading-[1.05] tracking-[-0.04em] sm:text-5xl lg:text-6xl",
  h2: "text-balance text-[1.875rem] font-[550] leading-[1.12] tracking-[-0.035em] sm:text-4xl lg:text-[2.5rem]",
  h3: "text-balance text-base font-medium leading-6 tracking-[-0.01em] text-heading",
  lead: "text-pretty text-base leading-7 text-tint/[0.72] sm:text-[1.0625rem] sm:leading-8",
  body: "text-pretty text-[0.9375rem] leading-7 text-tint/[0.7]",
  bodyStrong: "text-pretty text-base leading-7 text-tint/[0.86]",
  caption: "font-mono text-xs leading-5 text-tint/[0.7]",

  // ---- Surfaces -----------------------------------------------------------------------------------
  // A raised panel: near-opaque frosted fill (so the dot field never shows through text), hairline border, a 1px top highlight and a soft drop shadow for depth.
  surface:
    "rounded-lg border border-border bg-[#0e0f12]/90 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_28px_56px_-32px_rgba(0,0,0,0.7)]",
  // Header strip of a dashboard-style panel (Hero log, Replay, Demo story).
  panelBar: "flex items-center justify-between gap-4 border-b border-border bg-white/[0.025] px-5 py-3",
  // Panel that lifts its border a little on hover. Only for panels that group content, never for buttons.
  hoverBorder: "transition-colors duration-200 hover:border-white/[0.16]",
  // Square icon tile used by How it works and Features.
  iconTile: "grid shrink-0 place-items-center rounded-md border border-border bg-white/[0.035] text-tint/80",
  // Coloured tints for status text and small chips (blue accent, red danger, green success).
  chipAccent: "rounded-md bg-[rgba(110,150,255,0.12)] px-2 py-0.5 text-accent",
} as const;
