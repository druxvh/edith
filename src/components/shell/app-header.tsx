"use client";

import { House, Settings } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { IconButton } from "@/components/bench/icon-button";
import { cn } from "@/lib/utils";
import { setUi } from "@/store/ui-store";

export type Workspace = "import" | "edit" | "export";
const WORKSPACES: { id: Workspace; label: string }[] = [
  { id: "import", label: "Import" },
  { id: "edit", label: "Edit" },
  { id: "export", label: "Export" },
];

/** The same bar on every screen: where you are, what is open, and the few things that apply everywhere. */
export function AppHeader({ workspace, onWorkspace, disabled = [], title, children }: { workspace: Workspace; onWorkspace: (next: Workspace) => void; disabled?: Workspace[]; title: ReactNode; children?: ReactNode }) {
  return (
    <header className="grid h-11 shrink-0 grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-3 px-3">
      <div className="flex items-center gap-4">
        <Link href="/" aria-label="Home" className="flex h-7 items-center gap-2 rounded-md px-1.5 text-foreground outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-ring">
          <House className="size-[18px]" aria-hidden="true" />
          <span className="font-semibold tracking-tight max-sm:hidden">Edith</span>
        </Link>
        <nav aria-label="Workspaces" className="flex h-11 gap-4">
          {WORKSPACES.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-current={workspace === id ? "page" : undefined}
              disabled={disabled.includes(id)}
              onClick={() => onWorkspace(id)}
              className={cn(
                "relative outline-none focus-visible:text-value disabled:opacity-35",
                workspace === id ? "text-white after:absolute after:inset-x-0 after:bottom-2 after:h-0.5 after:rounded-full after:bg-white" : "text-muted-foreground enabled:hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </nav>
      </div>
      <div className="min-w-0 text-center">{title}</div>
      <div className="flex items-center justify-end gap-0.5">
        {children}
        <IconButton label="Settings" onClick={() => setUi({ dialog: "settings" })}><Settings /></IconButton>
      </div>
    </header>
  );
}
