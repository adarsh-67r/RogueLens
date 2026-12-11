import { Check, Hand, Lock, Radar, Search, Undo2 } from "lucide-react";
import Image from "next/image";
import { Container } from "./container";
import { Spotlight } from "./spotlight";

// The same five stages the console shows for every incident.
const steps = [
  { title: "Detected", body: "A refund breaks policy, and an incident opens.", Icon: Radar },
  { title: "Investigated", body: "An AI investigator reads the evidence and names the likely cause.", Icon: Search },
  { title: "Your approval", body: "Nothing is frozen until you decide.", Icon: Hand, gate: true },
  { title: "Frozen", body: "Only the risky tool is blocked, so the agent can keep doing everything else.", Icon: Lock },
  { title: "Rolled back", body: "The agent returns to its previous version once you approve that too.", Icon: Undo2 },
];

// The line that draws as you scroll is adapted from the "Timeline" component on 21st.dev
// (https://21st.dev/@my/components/karaui-timeline), using CSS scroll timelines instead of a motion library.
export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className="flex min-h-[calc(100svh-3.5rem)] scroll-mt-14 items-center py-16">
      <Container className="grid items-center gap-12 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16">
        <div>
          <h2 id="how-title" className="text-balance text-4xl font-semibold tracking-[-0.035em] sm:text-5xl">
            How it works
          </h2>
          <ol className="relative mt-10 flex flex-col gap-6">
            <span aria-hidden="true" className="absolute bottom-4 left-4 top-4 w-px bg-border" />
            <span aria-hidden="true" className="draw absolute bottom-4 left-4 top-4 w-px origin-top bg-foreground/60" />
            {steps.map(({ title, body, Icon, gate }) => (
              <li key={title} className="relative flex gap-4">
                <span
                  className={`grid size-8 shrink-0 place-items-center rounded-full border bg-background ${gate ? "border-warning text-warning" : "border-border text-muted"}`}
                >
                  <Icon aria-hidden="true" className="size-3.5" />
                </span>
                <div>
                  <p className={`font-medium leading-8 ${gate ? "text-warning" : "text-foreground"}`}>{title}</p>
                  <p className="text-pretty text-[0.9375rem] leading-6 text-muted">{body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="rise">
          <Spotlight className="panel p-2">
            <Image
              src="/incident.png"
              width={1100}
              height={465}
              sizes="(min-width: 1024px) 700px, 100vw"
              alt="A resolved incident in the RogueLens console: all five stages complete, with the amount refunded in error and the time taken to freeze."
              className="h-auto w-full rounded-lg"
            />
          </Spotlight>
          <p className="mt-6 flex items-center gap-2 text-sm text-muted">
            <Check aria-hidden="true" className="size-4 text-success" />
            Every step is written to a tamper-evident audit log.
          </p>
        </div>
      </Container>
    </section>
  );
}
