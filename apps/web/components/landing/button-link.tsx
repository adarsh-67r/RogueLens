import type { ReactNode } from "react";

type Variant = "primary" | "secondary";
type Size = "md" | "sm";

const base =
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium tracking-[-0.005em] transition-[background-color,border-color,box-shadow] duration-200 " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70";

const variants: Record<Variant, string> = {
  // Solid light button: the single highest-contrast element in any view.
  primary:
    "bg-foreground text-background shadow-[inset_0_1px_0_rgba(255,255,255,0.6),0_10px_28px_-12px_rgba(255,255,255,0.35)] hover:bg-white/85",
  secondary:
    "border border-white/[0.14] bg-white/[0.03] text-foreground hover:border-white/30 hover:bg-white/[0.07]",
};

const sizes: Record<Size, string> = {
  md: "h-11 px-5 text-[0.9375rem]",
  sm: "h-9 px-3.5 text-sm",
};

export function ButtonLink({
  href,
  variant = "secondary",
  size = "md",
  external = false,
  children,
}: {
  href: string;
  variant?: Variant;
  size?: Size;
  external?: boolean;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className={`${base} ${sizes[size]} ${variants[variant]}`}
    >
      {children}
    </a>
  );
}
