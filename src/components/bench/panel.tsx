import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** One pane of the bench. Panels sit on the near-black ground with a gap between them. */
export function Panel({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <section aria-label={label} className={cn("flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-lg bg-panel", className)}>
      {children}
    </section>
  );
}

export function PanelTitle({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex h-9 shrink-0 items-center gap-2 border-b px-3">
      <h2 className="min-w-0 truncate text-sm text-white">{children}</h2>
      <div className="ml-auto flex items-center gap-0.5">{actions}</div>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-1.5 px-8 py-10 text-center">
      <p className="text-sm text-foreground">{title}</p>
      {children ? <div className="max-w-64 text-xs leading-relaxed text-pretty text-muted-foreground">{children}</div> : null}
    </div>
  );
}
