import type { ReactNode } from "react";

// Single source of truth for the content width. The page has no background of its own. The particle
// network (components/ParticleBackground.tsx) shows through everywhere, and sections are separated by spacing.
export const PAGE_COLUMN_WIDTH = 1280;

// Inner padding for all content. Increases with screen size so text never touches the column edge.
const GUTTER = "px-6 sm:px-10 lg:px-16";

export function Container({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`mx-auto w-full ${GUTTER} ${className}`}>{children}</div>;
}

export function PageColumn({ children }: { children: ReactNode }) {
  return (
    <div className="relative mx-auto w-full overflow-x-clip" style={{ maxWidth: PAGE_COLUMN_WIDTH }}>
      {children}
    </div>
  );
}
