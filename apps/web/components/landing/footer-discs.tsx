// Three glass discs for the footer banner. Each has a thin iridescent rim, a dark glossy inner surface and a
// shadowed lower edge for thickness. They drift slowly at different speeds so the banner feels alive.
// Motion is switched off for users who prefer reduced motion. Decorative only: aria-hidden, pointer-events-none.

const RIM = "conic-gradient(from 200deg, #e4e4e7, #71717a, #a1a1aa, #52525b, #d4d4d8, #e4e4e7)";

const keyframes = `
@keyframes rl-drift-a { 0%, 100% { transform: translate3d(0, 0, 0); } 50% { transform: translate3d(8px, -14px, 0); } }
@keyframes rl-drift-b { 0%, 100% { transform: translate3d(0, 0, 0); } 50% { transform: translate3d(-10px, 12px, 0); } }
@keyframes rl-drift-c { 0%, 100% { transform: translate3d(0, 0, 0); } 50% { transform: translate3d(12px, 8px, 0); } }
@media (prefers-reduced-motion: reduce) { .rl-disc { animation: none !important; } }
`;

function Disc({
  position,
  tilt,
  drift,
  duration,
  delay = "0s",
}: {
  position: string;
  tilt: string;
  drift: string;
  duration: string;
  delay?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`rl-disc pointer-events-none absolute ${position}`}
      style={{ animation: `${drift} ${duration} ease-in-out ${delay} infinite` }}
    >
      <div className={`relative size-full ${tilt}`}>
        <div className="absolute inset-0 translate-y-1.5 rounded-[50%] bg-[#0b0b0d] blur-[2px]" />
        <div
          className="absolute inset-0 rounded-[50%] p-[1.5px] shadow-[0_14px_30px_-10px_rgba(161,161,170,0.55)]"
          style={{ background: RIM }}
        >
          <div className="relative size-full overflow-hidden rounded-[50%] bg-[radial-gradient(90%_80%_at_35%_15%,#1c1d21_0%,#111214_55%,#08080a_100%)] shadow-[inset_0_-8px_14px_-7px_rgba(161,161,170,0.6),inset_0_3px_8px_-3px_rgba(255,255,255,0.25)]">
            <div className="absolute inset-x-[14%] top-[8%] h-[30%] rounded-[50%] bg-gradient-to-b from-heading/[0.16] to-transparent" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function FooterDiscs() {
  return (
    <>
      <style>{keyframes}</style>
      <Disc
        drift="rl-drift-a"
        duration="14s"
        position="left-[4%] top-[50%] h-[4.5rem] w-[8.25rem] max-sm:left-[-12px] max-sm:top-auto max-sm:bottom-[-8px] max-sm:h-[3.25rem] max-sm:w-[6rem]"
        tilt="rotate-[20deg]"
      />
      <Disc
        drift="rl-drift-b"
        duration="18s"
        delay="-6s"
        position="right-[4%] top-[8%] h-[5rem] w-[8.5rem] max-sm:right-[-12px] max-sm:top-[-10px] max-sm:h-[3.25rem] max-sm:w-[6rem]"
        tilt="-rotate-[20deg]"
      />
      <Disc
        drift="rl-drift-c"
        duration="11s"
        delay="-3s"
        position="left-[14%] top-[10%] h-[3.25rem] w-[5.25rem] max-sm:left-[6%] max-sm:top-[3%] max-sm:h-[2.5rem] max-sm:w-[4.25rem]"
        tilt="rotate-[12deg]"
      />
    </>
  );
}
