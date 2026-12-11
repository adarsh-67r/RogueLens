// Every section opens the same way: the signal line coming down from the section above, its number, and a
// two-part heading (the claim in white, the detail in grey).
export function SectionHead({ id, index, label, title, detail }: { id: string; index?: string; label: string; title: string; detail: string }) {
  return (
    <div className="reveal">
      <span aria-hidden="true" className="connector block" />
      <p className="mt-5 flex items-center gap-3 text-sm text-muted">
        {index && <span className="tabular-nums text-subtle">{index}</span>}
        {label}
      </p>
      <h2 id={id} className="mt-4 text-balance text-[2.25rem] font-semibold leading-[1.06] tracking-[-0.04em] sm:text-[2.75rem] lg:text-5xl">
        {title} <span className="block text-subtle">{detail}</span>
      </h2>
    </div>
  );
}
