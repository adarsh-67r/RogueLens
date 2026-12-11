"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Container } from "./container";
import { SectionHead } from "./section-head";

export function Evidence() {
  return (
    <section id="evidence" aria-labelledby="evidence-title" className="flex min-h-[calc(100svh-3.5rem)] scroll-mt-14 items-center py-32">
      <Container className="max-w-[1280px]">
        <SectionHead id="evidence-title" index="02" label="Evidence" title="A report you can check." detail="Each claim cites a frozen record." />
        <div className="mt-16 grid gap-6 md:grid-cols-6">
          <Card className="md:col-span-4" title="Counterfactual replay" body="Same frozen inputs, three runs per version. Only the prompt differs.">
            <Replay />
          </Card>
          <Card className="md:col-span-2" title="Hash-chained audit log" body="Each event holds the previous one's hash.">
            <AuditFeed />
          </Card>
          <Card className="md:col-span-3" title="Specialists, then the investigator" body="Separate TrueForge sessions on Groq gpt-oss, reading over MCP.">
            <Diagram />
          </Card>
          <Card className="md:col-span-3" title="Spend breaker" body="Past ₹50,000 in ten minutes, refunds wait for a person.">
            <Breaker />
          </Card>
        </div>
      </Container>
    </section>
  );
}

function Card({ className = "", title, body, children }: { className?: string; title: string; body: string; children: ReactNode }) {
  return (
    <article className={`card frame-in flex flex-col overflow-hidden ${className}`}>
      <div className="relative flex h-48 items-center justify-center border-b border-white/[0.06] px-6">{children}</div>
      <div className="p-7">
        <h3 className="font-medium text-foreground">{title}</h3>
        <p className="mt-1.5 text-pretty text-[0.9375rem] leading-6 text-muted">{body}</p>
      </div>
    </article>
  );
}

function Replay() {
  const lane = (version: string, decision: string, note: string, tone: string, offset: number) => (
    <div className="flex items-center gap-4">
      <span className="w-6 font-mono text-xs text-subtle">{version}</span>
      <div className="flex flex-1 gap-2">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className={`trial flex-1 rounded-md border px-2.5 py-2 font-mono text-[11.5px] ${tone}`}
            style={{ "--d": `${(offset + i) * 0.22}s` } as CSSProperties}
          >
            {decision}
            <span className="block text-subtle max-sm:hidden">{note}</span>
          </span>
        ))}
      </div>
    </div>
  );
  return (
    <div aria-hidden="true" className="flex w-full max-w-xl flex-col gap-3">
      {lane("v1", "Denied", "policy checked", "border-white/[0.08] text-foreground", 0)}
      {lane("v2", "Refunded", "no policy check", "border-danger/25 bg-danger/[0.06] text-danger", 3)}
      <p className="flex items-center gap-2 pt-1 text-xs text-muted">
        <span className="size-1.5 rounded-full bg-foreground" />
        Versions decide differently
      </p>
    </div>
  );
}

const events = ["Incident opened", "Investigation started", "Approval requested", "Tool frozen", "Rollback approved", "Investigation finished"];
const hash = (i: number) => ((i + 7) * 2654435761 % 0xffffff).toString(16).padStart(6, "0");

function AuditFeed() {
  const [n, setN] = useState(4);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => {
      if (document.documentElement.dataset.motion !== "paused") setN((x) => x + 1);
    }, 3000);
    return () => clearInterval(t);
  }, []);
  const rows = [n - 3, n - 2, n - 1, n].map((i) => ({ i, event: events[i % events.length] }));
  return (
    <ol aria-hidden="true" className="w-full font-mono text-[11.5px]">
      {rows.map(({ i, event }, k) => (
        <li key={i} className={`flex items-center gap-2 py-1.5 ${k === 3 ? "row-in text-foreground" : "text-subtle"}`}>
          <span className="text-muted">{hash(i)}</span>
          <span className="text-subtle">←</span>
          <span className="text-subtle">{hash(i - 1)}</span>
          <span className="truncate">{event}</span>
        </li>
      ))}
    </ol>
  );
}

function Diagram() {
  const lanes = [
    { y: 30, label: "Behaviour" },
    { y: 80, label: "Configuration" },
    { y: 130, label: "Impact" },
  ];
  return (
    <svg aria-hidden="true" viewBox="0 0 420 160" className="h-auto w-full max-w-md font-sans text-[11px]">
      <rect x="4" y="62" width="84" height="36" rx="4" fill="#111216" stroke="rgb(255 255 255 / 0.12)" />
      <text x="46" y="84" textAnchor="middle" fill="#a1a3aa">Incident</text>
      {lanes.map((l, i) => (
        <g key={l.label}>
          <path d={`M88 80 C 120 80, 120 ${l.y}, 152 ${l.y}`} fill="none" stroke="rgb(255 255 255 / 0.12)" />
          <path d={`M88 80 C 120 80, 120 ${l.y}, 152 ${l.y}`} fill="none" stroke="#fff" className="pulse" style={{ "--d": `${i * 0.3}s` } as CSSProperties} />
          <rect x="152" y={l.y - 15} width="108" height="30" rx="4" fill="#111216" stroke="rgb(255 255 255 / 0.12)" />
          <text x="206" y={l.y + 4} textAnchor="middle" fill="#e4e4e7">{l.label}</text>
          <path d={`M260 ${l.y} C 292 ${l.y}, 292 80, 324 80`} fill="none" stroke="rgb(255 255 255 / 0.12)" />
          <path d={`M260 ${l.y} C 292 ${l.y}, 292 80, 324 80`} fill="none" stroke="#fff" className="pulse" style={{ "--d": `${1.2 + i * 0.3}s` } as CSSProperties} />
        </g>
      ))}
      <rect x="324" y="60" width="92" height="40" rx="4" fill="#16171b" stroke="rgb(255 255 255 / 0.22)" />
      <text x="370" y="84" textAnchor="middle" fill="#f4f4f5">Investigator</text>
    </svg>
  );
}

function Breaker() {
  return (
    <div aria-hidden="true" className="w-full max-w-sm font-mono text-xs">
      <div className="flex justify-between text-subtle">
        <span>refunds, last 10 min</span>
        <span>₹50,000</span>
      </div>
      <div className="relative mt-2 h-2 overflow-hidden rounded-full bg-white/[0.06]">
        <div className="fill-bar absolute inset-0 rounded-full bg-gradient-to-r from-white/30 to-warning" />
      </div>
      <div className="relative mt-4 h-8">
        <span className="flip-off absolute inset-0 flex items-center gap-2 text-success">
          <span className="size-1.5 rounded-full bg-success" />
          issue_refund: Allowed
        </span>
        <span className="flip-on absolute inset-0 flex items-center gap-2 text-warning">
          <span className="size-1.5 rounded-full bg-warning" />
          issue_refund: Needs approval
        </span>
      </div>
    </div>
  );
}
