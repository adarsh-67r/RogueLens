import { Container } from "./container";

const steps = [
  { title: "Observe", body: "Records what the agent does, and which prompt and tools it used." },
  { title: "Investigate", body: "An AI investigator reads the evidence and names the likely cause." },
  { title: "Approve", body: "Nothing changes until you say so. Then only the risky tool is frozen." },
  { title: "Fix", body: "Roll back the bad change, and check that the problem has stopped." },
];

export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className="scroll-mt-14 py-24 md:py-32">
      <Container>
        <h2 id="how-title" className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
          From a bad decision to a safe fix
        </h2>
        <ol className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            // The third step is the human gate, so it alone is marked in the "waiting for you" colour.
            <li key={s.title} className={`border-t pt-5 ${i === 2 ? "border-warning" : "border-border"}`}>
              <p className={`text-sm tabular-nums ${i === 2 ? "text-warning" : "text-subtle"}`}>{i + 1}</p>
              <p className="mt-3 font-medium text-foreground">{s.title}</p>
              <p className="mt-2 text-pretty text-[0.9375rem] leading-7 text-muted">{s.body}</p>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}
