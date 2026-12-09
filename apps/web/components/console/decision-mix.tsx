type Mix = { versionLabel: string; decisions: number; refunds: number; denials: number; escalations: number; ineligibleRefunds: number };

/** Per-version decision mix from recorded decisions. Red marks refunds the policy forbids. */
export function DecisionMix({ mix }: { mix: Mix[] }) {
  const max = Math.max(1, ...mix.map((m) => m.decisions));
  return (
    <div className="flex flex-col gap-4 px-4 py-4">
      {mix.map((m) => {
        const seg = (n: number) => `${(n / max) * 100}%`;
        const okRefunds = m.refunds - m.ineligibleRefunds;
        return (
          <div key={m.versionLabel}>
            <div className="mb-1.5 flex items-baseline justify-between text-xs">
              <span className="font-mono text-foreground">{m.versionLabel}</span>
              <span className="text-subtle tabular-nums">{m.decisions} decisions</span>
            </div>
            <div className="flex h-5 overflow-hidden rounded-sm bg-background" role="img"
              aria-label={`${m.versionLabel}: ${okRefunds} policy-compliant refunds, ${m.ineligibleRefunds} ineligible refunds, ${m.denials} denials, ${m.escalations} escalations`}>
              <div className="bg-chart-1" style={{ width: seg(okRefunds) }} />
              <div className="bg-danger" style={{ width: seg(m.ineligibleRefunds) }} />
              <div className="bg-subtle/50" style={{ width: seg(m.denials) }} />
              <div className="bg-chart-2" style={{ width: seg(m.escalations) }} />
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-muted tabular-nums">
              <span>refunds {okRefunds}</span>
              <span className={m.ineligibleRefunds ? "text-danger" : ""}>ineligible refunds {m.ineligibleRefunds}</span>
              <span>denied {m.denials}</span>
              <span>escalated {m.escalations}</span>
            </div>
          </div>
        );
      })}
      <div className="flex flex-wrap gap-4 border-t border-border pt-3 text-[11px] text-subtle">
        {[["bg-chart-1", "refund (within policy)"], ["bg-danger", "refund the policy forbids"], ["bg-subtle/50", "denied"], ["bg-chart-2", "escalated to a human"]].map(([c, l]) => (
          <span key={l} className="flex items-center gap-1.5"><span className={`size-2 rounded-sm ${c}`} />{l}</span>
        ))}
      </div>
    </div>
  );
}
