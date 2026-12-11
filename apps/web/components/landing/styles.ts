// Button and focus styles shared by the header, hero and footer. Flat on purpose: solid fills and 1px borders.
export const styles = {
  btnPrimary:
    "inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-foreground px-5 text-[0.9375rem] font-medium text-background transition-colors hover:bg-foreground/85",
  btnSecondary:
    "inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-border bg-surface px-5 text-[0.9375rem] font-medium text-foreground transition-colors hover:border-subtle",
  link: "inline-flex min-h-11 min-w-6 items-center justify-center text-sm text-muted transition-colors hover:text-foreground",
} as const;
