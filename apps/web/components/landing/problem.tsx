import { Container } from "./container";
import { ui } from "./ui";

function Section({
  id,
  children,
}: {
  id: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="group/section py-16">
      <Container>{children}</Container>
    </section>
  );
}

function SectionHeading({
  id,
  className = "",
  children,
}: {
  id: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <h2 id={id} className={`mb-8 text-3xl font-semibold tracking-tight ${className}`}>
      {children}
    </h2>
  );
}

const points = [
  {
    title: "Agents now take real actions",
    body: "They issue refunds, change accounts and touch production systems.",
  },
  {
    title: "Logs show what, not why",
    body: "When something goes wrong, a log tells you what happened. It rarely tells you why.",
  },
  {
    title: "Shutting everything down is too blunt",
    body: "Turning off the whole agent stops good work too. Doing nothing leaves the risk running.",
  },
];

export function Problem() {
  return (
    <Section id="why">
      <SectionHeading id="why" className="max-w-[26ch] transition-[font-size] duration-500 group-has-[li:hover]/section:text-4xl sm:group-has-[li:hover]/section:text-5xl">
        An agent can follow its permissions and still break the business&apos;s intent.
      </SectionHeading>

      <ul className={`${ui.contentGap} grid gap-4 md:grid-cols-3`}>
        {points.map((p) => (
          <li
            key={p.title}
            className={`flex flex-col p-7 md:p-8 ${ui.surface} transition-[box-shadow,border-color,background-color] duration-500 hover:border-white/[0.24] hover:bg-white/[0.045] hover:shadow-[0_0_56px_-10px_rgba(156,163,175,0.5)] md:min-h-44`}
          >
            <h3 className={`${ui.h3} text-[1.0625rem]`}>{p.title}</h3>
            <p className={`${ui.body} mt-3`}>{p.body}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}
