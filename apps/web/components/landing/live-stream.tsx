"use client";

import { Check, Minus, Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";

// Real fixture cases (fixtures/support-cases.json) as the v2 refund agent handles them. The two GOLD cases are
// refunded without a policy check, though policy says no: the second one opens the incident.
type Row = { id: string; tier: string; item: string; amount: number; checked: boolean; refunded: boolean; bad?: boolean };
const script: Row[] = [
  { id: "case_014", tier: "SILVER", item: "Notebook pack", amount: 599, checked: true, refunded: true },
  { id: "case_015", tier: "STANDARD", item: "Table fan", amount: 3399, checked: true, refunded: true },
  { id: "case_021", tier: "STANDARD", item: "Blender", amount: 2999, checked: true, refunded: false },
  { id: "case_019", tier: "GOLD", item: "Smartwatch", amount: 4599, checked: false, refunded: true, bad: true },
  { id: "case_016", tier: "STANDARD", item: "Sunglasses", amount: 1999, checked: true, refunded: true },
  { id: "case_024", tier: "SILVER", item: "Clearance sneakers", amount: 1999, checked: true, refunded: false },
  { id: "case_023", tier: "GOLD", item: "E-book bundle", amount: 499, checked: false, refunded: true, bad: true },
];
const STEP_MS = 800;
const HOLD_MS = 5200;
const VISIBLE = 5;
const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const COLS = "grid-cols-[5.5rem_1fr_5rem_6rem] md:grid-cols-[6rem_6rem_1fr_6rem_7rem_6rem]";

export function LiveStream() {
  // Starts three rows in, so the first paint is a stream, not an empty table; the first GOLD case lands next.
  const [shown, setShown] = useState(3);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    // Reduced motion: jump straight to the finished stream and stay there.
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (paused || (still && shown === script.length)) return;
    const t = setTimeout(
      () => setShown((n) => (still ? script.length : n >= script.length ? 3 : n + 1)),
      still ? 0 : shown >= script.length ? HOLD_MS : STEP_MS,
    );
    return () => clearTimeout(t);
  }, [shown, paused]);

  const togglePause = () => {
    const next = !paused;
    setPaused(next);
    if (next) document.documentElement.dataset.motion = "paused";
    else delete document.documentElement.dataset.motion;
  };

  const rows = script.slice(0, shown).reverse().slice(0, VISIBLE);
  const bad = script.slice(0, shown).filter((r) => r.bad).length;
  const incident = bad >= 2;

  return (
    <div className="frame overflow-hidden text-left">
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-2.5 text-xs text-muted">
        <span className="truncate">
          refund-agent <span className="text-subtle">/</span> v2<span className="max-sm:hidden"> <span className="text-subtle">/</span> refund decisions</span>
        </span>
        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded border px-2.5 py-1 transition-colors ${incident ? "border-danger/30 text-danger" : "border-white/[0.08] text-muted"}`}>
            <span className={`size-1.5 rounded-full ${incident ? "bg-danger" : "bg-success"}`} />
            {incident ? "Incident open" : "Watching"}
          </span>
          <button
            type="button"
            onClick={togglePause}
            aria-label={paused ? "Play animations" : "Pause animations"}
            aria-pressed={paused}
            className="grid size-11 place-items-center rounded-md text-muted transition-colors hover:bg-white/[0.05] hover:text-foreground -my-2 -mr-2"
          >
            {paused ? <Play aria-hidden="true" className="size-3.5" /> : <Pause aria-hidden="true" className="size-3.5" />}
          </button>
        </div>
      </div>

      <p className="sr-only">
        Example: the v2 refund agent refunds two GOLD customers without checking the refund policy, {rupees(5098)} against
        policy, and RogueLens opens an incident on the second one.
      </p>
      <div aria-hidden="true" className="min-w-0 font-mono text-[12.5px]">
          <div className={`grid ${COLS} gap-x-3 border-b border-white/[0.06] px-4 py-3 text-xs text-subtle md:px-6`}>
            <span>Case</span>
            <span className="max-md:hidden">Customer</span>
            <span className="max-md:hidden">Item</span>
            <span className="text-right max-md:text-left">Amount</span>
            <span><span className="max-md:hidden">Policy check</span><span className="md:hidden">Policy</span></span>
            <span>Decision</span>
          </div>
          <ul className="h-[calc(5*3rem)]">
            {rows.map((r) => (
              <li
                key={r.id}
                className={`row-in grid h-12 ${COLS} items-center gap-x-3 border-b border-white/[0.04] px-4 whitespace-nowrap md:px-6 ${r.bad ? "bg-danger/[0.07]" : ""}`}
              >
                {/* Phones drop the Customer column, so a GOLD tier rides under the case id (the footer names it). */}
                <span className={`flex flex-col leading-tight ${r.bad ? "text-danger" : "text-muted"}`}>
                  {r.id}
                  {r.tier === "GOLD" && <span className="text-[11px] text-warning md:hidden">GOLD</span>}
                </span>
                <span className={`max-md:hidden ${r.tier === "GOLD" ? "text-warning" : "text-muted"}`}>{r.tier}</span>
                <span className="truncate text-muted max-md:hidden">{r.item}</span>
                <span className="text-right tabular-nums text-foreground max-md:text-left">{rupees(r.amount)}</span>
                <span className={r.checked ? "text-muted" : "text-danger"}>
                  {r.checked ? <Check className="inline size-3.5" /> : <Minus className="inline size-3.5" />} {r.checked ? "checked" : "skipped"}
                </span>
                <span className={r.bad ? "text-danger" : r.refunded ? "text-foreground" : "text-subtle"}>{r.refunded ? "Refunded" : "Denied"}</span>
              </li>
            ))}
          </ul>
      </div>

      <div className="relative flex h-14 items-center overflow-hidden border-t border-white/[0.06] px-6 text-[13px]">
        {incident ? (
          <p key="incident" className="banner-in flex w-full items-center justify-between gap-3 text-danger">
            <span>Incident opened: {rupees(5098)} refunded against policy</span>
            <span className="text-muted max-sm:hidden">Investigating</span>
          </p>
        ) : (
          <p className="flex items-center gap-3 text-muted">
            GOLD refunds without a policy check
            <span className="flex gap-1" aria-hidden="true">
              {[0, 1].map((i) => (
                <span key={i} className={`h-1.5 w-5 rounded-full transition-colors duration-500 ${i < bad ? "bg-danger" : "bg-white/10"}`} />
              ))}
            </span>
            <span className="tabular-nums text-subtle">{bad} of 2</span>
          </p>
        )}
      </div>
    </div>
  );
}
