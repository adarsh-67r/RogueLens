import type { ReactNode } from "react";

// Inner padding for all content. Increases with screen size so text never touches the column edge.
const GUTTER = "px-6 sm:px-10 lg:px-16";

export function Container({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`mx-auto w-full ${GUTTER} ${className}`}>{children}</div>;
}
