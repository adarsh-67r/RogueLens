// Glass tokens shared by the header and footer. Each caller sets its own radius:
// rounded-full for pills and buttons, rounded-3xl for panels.
export const glass = {
  pane:
    "border border-white/[0.08] bg-[#0e0f12]/80 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_40px_80px_-40px_rgba(0,0,0,0.9)]",
  pill:
    "border border-white/[0.1] bg-white/[0.04] backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_12px_32px_-12px_rgba(0,0,0,0.8)]",
  btnPrimary:
    "inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-white px-5 text-[0.9375rem] font-medium text-[#09090b] shadow-[0_0_28px_-4px_rgba(255,255,255,0.45)] transition-colors duration-200 hover:bg-white/90",
  btnGlass:
    "inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-white/[0.16] bg-white/[0.04] px-5 text-[0.9375rem] font-medium text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] backdrop-blur-xl transition-colors duration-200 hover:border-white/30 hover:bg-white/[0.09]",
  focus: "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70",
} as const;
