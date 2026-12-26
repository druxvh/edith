"use client";

import { Redo2, Undo2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { IconButton } from "@/components/bench/icon-button";
import { cn } from "@/lib/utils";
import { redo, travel, undo, useHistory, useProjectStore } from "@/store/project-store";

/** Every step since the project was opened, in words. Clicking one goes back to it, or forward again. */
export function HistoryPanel() {
  const past = useHistory((history) => history.pastStates);
  const future = useHistory((history) => history.futureStates);
  const action = useProjectStore((state) => state.action);
  const current = useRef<HTMLLIElement>(null);
  const steps = [...past.map((s) => s.action ?? ""), action, ...future.toReversed().map((s) => s.action ?? "")];
  const now = past.length;
  useEffect(() => {
    current.current?.scrollIntoView({ block: "nearest" });
  }, [now, steps.length]);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-1 border-b px-2">
        <span className="flex-1 px-1 text-xs text-muted-foreground">Click a step to go back to it</span>
        <IconButton label="Undo" shortcut="undo" disabled={past.length === 0} onClick={undo}><Undo2 /></IconButton>
        <IconButton label="Redo" shortcut="redo" disabled={future.length === 0} onClick={redo}><Redo2 /></IconButton>
      </div>
      <ol className="thin-scroll min-h-0 flex-1 overflow-y-auto p-1">
        {steps.map((label, i) => (
          <li key={i} ref={i === now ? current : undefined}>
            <button
              type="button"
              aria-current={i === now ? "step" : undefined}
              onClick={() => travel(i - now)}
              className={cn("flex h-7 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[0.8125rem] outline-none focus-visible:ring-2 focus-visible:ring-ring", i === now ? "bg-white/12 text-white" : i > now ? "text-muted-foreground/60 hover:bg-white/6" : "text-foreground/80 hover:bg-white/6")}
            >
              <span className={cn("size-1.5 shrink-0 rounded-full", i === now ? "bg-value" : i > now ? "bg-white/15" : "bg-white/40")} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{label}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
