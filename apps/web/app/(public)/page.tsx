import { DecisionField } from "@/components/landing/decision-field";
import { InvestigationScroll } from "@/components/landing/investigation-scroll";

const GITHUB_URL = "https://github.com/adarsh-67r/RogueLens";

const capabilities = [
  [
    "Tool approval",
    "Every freeze, unfreeze and rollback stops at a request scoped to one agent and one tool.",
    "The request expires and nothing changes.",
  ],
  [
    "Sub-agents",
    "An investigator hands read-only work to three specialists: behaviour, config changes and impact.",
    "A failed specialist is reported as missing evidence. The others carry on.",
  ],
  [
    "Memory",
    "Past incidents are kept, so a repeat cause is recognised faster next time.",
    "It investigates from scratch and says so.",
  ],
  [
    "Context engineering",
    "Thousands of decisions are compacted to the few that matter before the model reads them.",
    "The report marks coverage as partial.",
  ],
  [
    "MCP tools",
    "Decision logs, config history and policies come in through read-only MCP tools.",
    "It retries once, then marks that evidence missing.",
  ],
  [
    "Sandboxed replay",
    "Bad cases are replayed on the previous config in a sandbox with no write tools.",
    "The cause is reported as unconfirmed.",
  ],
];

const gateFlow = [
  { who: "RogueLens", what: "proposes the change" },
  { who: "You", what: "approve or reject" },
  { who: "Platform", what: "applies it, once" },
];

function GitHubMark() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 fill-current">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

function LensMark() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="size-5">
      <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="m12.5 12.5 4.5 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="8.5" cy="8.5" r="1.75" className="fill-danger" />
    </svg>
  );
}

const shell = "mx-auto w-full max-w-[1120px] px-6";

export default function Home() {
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-border bg-background">
        <nav aria-label="Main" className={`${shell} flex h-14 items-center justify-between text-sm`}>
          <a href="#top" className="flex items-center gap-2 font-medium tracking-tight">
            <LensMark />
            RogueLens
          </a>
          <div className="flex items-center gap-6 text-muted">
            <a href="#investigation" className="hover:text-foreground max-sm:hidden">How it works</a>
            <a href="#safety" className="hover:text-foreground max-sm:hidden">Safety</a>
            <a href="#stack" className="hover:text-foreground max-sm:hidden">Stack</a>
            <a href={GITHUB_URL} className="flex items-center gap-2 hover:text-foreground">
              <GitHubMark />
              GitHub
            </a>
          </div>
        </nav>
      </header>

      <main id="top">
        <section aria-labelledby="hero-title" className="pt-20 md:pt-28">
          <div className={`${shell} grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-end`}>
            <h1
              id="hero-title"
              className="max-w-[16ch] text-[2.75rem] leading-none font-medium tracking-[-0.04em] text-balance sm:text-6xl lg:text-[5.25rem]"
            >
              A rogue decision looks normal until you look closer.
            </h1>
            <div>
              <p className="leading-relaxed text-muted text-pretty">
                RogueLens is incident response for AI agents. It finds the decisions that went wrong, traces them to
                the prompt or tool change behind them, and freezes the agent until a person approves a fix.
              </p>
              <div className="mt-6 flex flex-wrap gap-3 text-sm">
                <a
                  href="/app"
                  className="rounded-md bg-foreground px-4 py-2.5 font-medium text-background transition-colors hover:bg-white/85"
                >
                  Open the live demo
                </a>
                <a
                  href={GITHUB_URL}
                  className="flex items-center gap-2 rounded-md border border-border px-4 py-2.5 transition-colors hover:border-subtle"
                >
                  <GitHubMark />
                  View on GitHub
                </a>
                <a
                  href="#investigation"
                  className="px-2 py-2.5 text-muted transition-colors hover:text-foreground"
                >
                  Watch an investigation
                </a>
              </div>
            </div>
          </div>

          <div className="mt-16 border-y border-border">
            <div className={`${shell} flex justify-between py-3 text-xs text-subtle`}>
              <span>refund-agent, 72 of 1,284 decisions</span>
              <span className="max-sm:hidden">Move your cursor across the log</span>
            </div>
            <DecisionField />
          </div>
        </section>

        <InvestigationScroll />

        <section id="safety" aria-labelledby="safety-title" className="scroll-mt-14 border-t border-border py-28">
          <div className={shell}>
            <h2
              id="safety-title"
              className="mx-auto max-w-[18ch] text-center text-4xl font-medium tracking-[-0.03em] text-balance sm:text-5xl"
            >
              It never pulls the trigger on its own.
            </h2>
            <p className="mx-auto mt-5 max-w-[52ch] text-center text-muted text-pretty">
              RogueLens investigates without asking, but anything it can&apos;t undo waits for a person: rolling back a
              prompt or tool change, and freezing or unfreezing another agent&apos;s permissions.
            </p>

            <ol className="mx-auto mt-16 grid max-w-4xl md:grid-cols-3">
              {gateFlow.map((step, i) => (
                <li
                  key={step.who}
                  className={`py-6 max-md:border-l max-md:pl-6 md:border-t md:pr-6 ${
                    i === 1 ? "border-warning" : "border-border"
                  }`}
                >
                  <p className="font-medium">{step.who}</p>
                  <p className={`mt-1 text-sm ${i === 1 ? "text-warning" : "text-muted"}`}>{step.what}</p>
                </li>
              ))}
            </ol>

            <div className="mx-auto mt-10 max-w-4xl font-mono text-[13px]">
              <div className="flex flex-wrap justify-between gap-x-6 gap-y-1 border-t border-border py-3">
                <span>apr_02c9 freeze tool permission</span>
                <span className="text-subtle">demo:refund-agent:issue_refund</span>
                <span className="text-warning">pending, expires in 15 min</span>
              </div>
              <div className="flex flex-wrap justify-between gap-x-6 gap-y-1 border-y border-border py-3">
                <span>apr_02ca roll back prompt</span>
                <span className="text-subtle">demo:refund-agent:cfg_v2 to cfg_v1</span>
                <span className="text-subtle">queued behind apr_02c9</span>
              </div>
            </div>
          </div>
        </section>

        <section id="stack" aria-labelledby="stack-title" className="scroll-mt-14 border-t border-border py-28">
          <div className={shell}>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <h2 id="stack-title" className="text-4xl font-medium tracking-[-0.03em] sm:text-5xl">
                Built on TrueForge
              </h2>
              <p className="max-w-[40ch] text-muted text-pretty">
                TrueFoundry&apos;s open-source agent harness. Six capabilities, and what happens when each one fails.
              </p>
            </div>

            <table className="mt-12 w-full border-collapse text-left text-sm">
              <thead className="text-subtle max-md:sr-only">
                <tr className="border-b border-border">
                  <th scope="col" className="py-3 pr-6 font-normal">Capability</th>
                  <th scope="col" className="py-3 pr-6 font-normal">In RogueLens</th>
                  <th scope="col" className="py-3 font-normal">When it fails</th>
                </tr>
              </thead>
              <tbody>
                {capabilities.map(([name, use, fail]) => (
                  <tr key={name} className="border-b border-border align-top max-md:grid max-md:gap-1 max-md:py-5">
                    <th scope="row" className="py-5 pr-6 font-medium whitespace-nowrap max-md:p-0">{name}</th>
                    <td className="py-5 pr-6 text-muted text-pretty max-md:p-0">{use}</td>
                    <td className="py-5 text-subtle text-pretty max-md:p-0">{fail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <footer className="overflow-hidden border-t border-border">
        <div className={`${shell} flex flex-wrap items-center justify-between gap-6 py-12`}>
          <div>
            <p className="text-lg font-medium tracking-tight">The operator console is live.</p>
            <p className="mt-1 text-sm text-muted">Built for Code Relay 5.0, IIT Bhubaneswar. All demo data is synthetic.</p>
          </div>
          <a
            href={GITHUB_URL}
            className="flex items-center gap-2 rounded-md border border-border px-4 py-2.5 text-sm transition-colors hover:border-subtle"
          >
            <GitHubMark />
            Follow on GitHub
          </a>
        </div>
        <p
          aria-hidden="true"
          className="-mb-[0.2em] text-center text-[clamp(4rem,19vw,17rem)] leading-none font-medium tracking-[-0.06em] text-ghost select-none"
        >
          RogueLens
        </p>
      </footer>
    </>
  );
}
