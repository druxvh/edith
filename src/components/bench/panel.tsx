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

export interface TabItem<T extends string> {
  id: T;
  label: string;
}

/** Panel tabs: plain words with a rule under the open one. */
export function PanelTabs<T extends string>({ label, tabs, value, onChange, children }: { label: string; tabs: TabItem<T>[]; value: T; onChange: (id: T) => void; children?: ReactNode }) {
  return (
    <div className="flex h-9 shrink-0 items-center border-b px-3">
      <div role="tablist" aria-label={label} className="flex h-full min-w-0 gap-5 overflow-x-auto [scrollbar-width:none]">
        {tabs.map((tab) => {
          const open = tab.id === value;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={open}
              tabIndex={open ? 0 : -1}
              onClick={() => onChange(tab.id)}
              onKeyDown={(event) => {
                const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
                if (!step) return;
                event.preventDefault();
                const next = tabs[(tabs.findIndex((t) => t.id === value) + step + tabs.length) % tabs.length];
                onChange(next.id);
                (event.currentTarget.parentElement?.children[tabs.indexOf(next)] as HTMLElement | undefined)?.focus();
              }}
              className={cn(
                "relative h-full shrink-0 text-sm whitespace-nowrap outline-none focus-visible:text-value",
                open ? "text-white after:absolute after:inset-x-0 after:bottom-1 after:h-0.5 after:rounded-full after:bg-white" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <div className="ml-auto flex items-center gap-0.5 pl-2">{children}</div>
    </div>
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
