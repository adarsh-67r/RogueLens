import type { PropsWithChildren } from "react";
import { Container } from "./container";
import { ui } from "./ui";
import { BlastIcon, CauseIcon, LockIcon, MonitorIcon, RegistryIcon, ReportIcon } from "./icons";

function Section({ id, children }: PropsWithChildren<{ id: string }>) {
  return (
    <section id={id} className="py-20">
      <Container>{children}</Container>
    </section>
  );
}

function SectionHeading({ id, children }: PropsWithChildren<{ id: string }>) {
  return (
    <h2 id={`${id}-heading`} className={ui.h2}>
      {children}
    </h2>
  );
}

const features = [
  {
    title: "Agent Registry",
    body: "Register each agent with its purpose, model, prompt version, tools and business limits.",
    Icon: RegistryIcon,
  },
  {
    title: "Behaviour Monitoring",
    body: "Track the action mix, policy violations and config changes against a baseline.",
    Icon: MonitorIcon,
  },
  {
    title: "Root-Cause Investigation",
    body: "An AI investigator with specialist sub-agents reads the evidence and names the likely cause.",
    Icon: CauseIcon,
  },
  {
    title: "Blast-Radius Analysis",
    body: "List every run and transaction exposed to a suspect prompt, tool or policy.",
    Icon: BlastIcon,
  },
  {
    title: "Containment & Recovery",
    body: "Freeze one tool, require approval, and restore access only after explicit sign-off.",
    Icon: LockIcon,
  },
  {
    title: "Incident Report & Memory",
    body: "Keep findings, evidence and operator decisions for the next investigation.",
    Icon: ReportIcon,
  },
];

export function Features() {
  return (
    <Section id="features">
      <SectionHeading id="features">Everything an incident needs.</SectionHeading>

      {/* gap-px over a border-coloured fill draws the inner rules, so every cell is the same size
          and the outer edge is one clean rounded outline at any column count. */}
      <ul
        className={`${ui.contentGap} grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3`}
      >
        {features.map(({ title, body, Icon }) => (
          <li key={title} className="border-t border-border pt-7 transition-colors duration-200 hover:border-white/[0.24]">
            <span className={`${ui.iconTile} size-10`}>
              <Icon />
            </span>
            <h3 className={`${ui.h3} mt-7`}>{title}</h3>
            <p className={`${ui.body} mt-2.5`}>{body}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}
