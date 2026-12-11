"use client";

import { useState, type ReactNode } from "react";
import { ContainIcon, InvestigateIcon, LearnIcon, ObserveIcon } from "./icons";
import { Container } from "./container";
import { glass } from "./glass";
import { ui } from "./ui";

function Section({ id, children }: { id: string; children: ReactNode }) {
  return (
    <section id={id} className="py-20">
      <Container>{children}</Container>
    </section>
  );
}

function SectionHeading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={`${id}-heading`} className="mb-10 text-3xl font-semibold tracking-tight sm:text-4xl">
      {children}
    </h2>
  );
}

const steps = [
  { title: "Observe", body: "Capture what the agent does and which prompt, tools and policies it used.", Icon: ObserveIcon },
  { title: "Investigate", body: "An AI investigator reads the evidence and finds the likely cause.", Icon: InvestigateIcon },
  { title: "Contain", body: "Restrict only the risky tool, after a person approves.", Icon: ContainIcon },
  { title: "Learn", body: "Save the findings so a repeat cause is recognised faster.", Icon: LearnIcon },
];

// Where a card sits, by its offset from the front card: 0 front, 1 right, 2 far back, 3 left.
const layout = [
  "translate3d(0,0,0) rotateY(0deg) scale(1)",
  "translate3d(58%,0,-40px) rotateY(-30deg) scale(0.86)",
  "translate3d(0,-48%,-260px) scale(0.74)",
  "translate3d(-58%,0,-40px) rotateY(30deg) scale(0.86)",
];

const STAGGER = 160; // ms between cards as they move into place, in offset order

export function HowItWorks() {
  const [active, setActive] = useState(0);
  const n = steps.length;

  return (
    <Section id="how">
      <SectionHeading id="how">Four steps from a bad decision to a safe fix.</SectionHeading>

      {/* Depth carousel. Click a card to bring it to the front. The others follow in order:
          the next card, then the one after, then the last. */}
      <div className="relative mx-auto h-[25rem] w-full max-w-[44rem] sm:h-[23rem]">
        <ol className="absolute inset-0 [perspective:1200px]">
          {steps.map(({ title, body, Icon }, i) => {
            const offset = (i - active + n) % n;
            const front = offset === 0;
            return (
              <li
                key={title}
                className="absolute left-1/2 top-1/2 w-[min(20rem,78vw)]"
                style={{
                  transform: `translate(-50%, -50%) ${layout[offset]}`,
                  zIndex: [40, 30, 10, 20][offset],
                  opacity: offset === 2 ? 0.45 : front ? 1 : 0.75,
                  transition: `transform 700ms cubic-bezier(.2,.7,.2,1) ${offset * STAGGER}ms, opacity 700ms ease ${offset * STAGGER}ms`,
                }}
              >
                <button
                  type="button"
                  onClick={() => setActive(i)}
                  aria-label={`Step ${i + 1} of ${n}: ${title}`}
                  aria-current={front || undefined}
                  className={`block w-full rounded-lg border bg-[#141518]/80 p-7 text-left backdrop-blur-xl transition-[border-color,box-shadow] duration-500 hover:border-white/[0.22] ${
                    front
                      ? "border-white/[0.28] shadow-[0_0_60px_-10px_rgba(156,163,175,0.45)]"
                      : "border-border shadow-[0_24px_48px_-28px_rgba(0,0,0,0.9)]"
                  } ${glass.focus}`}
                >
                  <span className="flex items-center justify-between">
                    <span className={`${ui.iconTile} size-11`}>
                      <Icon />
                    </span>
                    <span className={`${ui.caption} tabular-nums`}>{i + 1}/{n}</span>
                  </span>
                  <span className={`${ui.h3} mt-7 block text-[1.0625rem]`}>{title}</span>
                  <span className={`${ui.body} mt-2.5 block`}>{body}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <div role="group" aria-label="Choose a step" className="mt-10 flex justify-center gap-2">
        {steps.map((s, i) => (
          <button
            key={s.title}
            type="button"
            onClick={() => setActive(i)}
            aria-label={`Show step ${i + 1}`}
            className={`h-1.5 rounded-full transition-all duration-500 ${
              i === active ? "w-6 bg-white/80" : "w-1.5 bg-white/[0.25] hover:bg-white/50"
            } ${glass.focus}`}
          />
        ))}
      </div>
    </Section>
  );
}
