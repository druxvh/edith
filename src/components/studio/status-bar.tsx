"use client";

import { Check, CircleHelp, Redo2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { layerById } from "@/lib/edl/layers";
import { blockLabel, shorten } from "@/lib/library/names";
import { useLayout } from "@/store/layout-store";
import { redo, undo, useHistory, useProjectStore } from "@/store/project-store";
import { setUi, useUiStore } from "@/store/ui-store";

/** One line that always answers three questions: what just happened, what can I do here, and is it saved. */
export function StatusBar() {
  return (
    <footer className="flex h-7 shrink-0 items-center gap-3 px-3 text-xs text-muted-foreground">
      <LastChange />
      <span className="min-w-0 flex-1 truncate text-right max-md:hidden"><Hint /></span>
      <Saved />
      <button type="button" onClick={() => setUi({ dialog: "shortcuts" })} className="flex items-center gap-1 rounded-md px-1 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-sm:hidden"><CircleHelp className="size-3.5" aria-hidden="true" />Shortcuts</button>
    </footer>
  );
}

function LastChange() {
  const change = useProjectStore((state) => state.change);
  const canUndo = useHistory((history) => history.pastStates.length > 0);
  if (!change) return <span className="min-w-0 truncate">Click anything on the timeline or in the picture to change it</span>;
  const undone = change.kind === "undo";
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <span key={change.count} data-testid="last-change" className="min-w-0 animate-in truncate text-foreground fade-in-0 slide-in-from-bottom-1 duration-200">
        {undone ? "Undid: " : change.kind === "redo" ? "Did again: " : ""}{change.label}
      </span>
      {undone ? <Button variant="ghost" size="xs" className="h-5 shrink-0" onClick={redo}><Redo2 aria-hidden="true" />Redo</Button> : <Button variant="ghost" size="xs" className="h-5 shrink-0" disabled={!canUndo} onClick={undo}><Undo2 aria-hidden="true" />Undo</Button>}
    </div>
  );
}

function Hint() {
  const tool = useUiStore((state) => state.tool);
  const reframing = useUiStore((state) => state.reframing);
  const selection = useUiStore((state) => state.selection);
  const count = useUiStore((state) => state.extra.length + 1);
  const project = useProjectStore((state) => state.project)!;
  const auto = useLayout((state) => state.autoPreview);
  if (tool === "razor") return <span className="text-value">Razor: click a clip, graphic, caption or sound to cut it. Press V to go back.</span>;
  if (reframing) return "Reframe: drag the picture, scroll to zoom";
  if (!selection) return auto ? "Drag from the library onto the timeline or the picture. Press / for every command." : "Press / for every command";
  if (selection.track === "layer") return `Layer ${layerById(project, selection.id)?.name ?? ""}: new graphics go here. Double-click the name to rename it.`;
  if (count > 1) return `${count} selected: drag one to move them all`;
  const name = shorten(blockLabel(project, selection), 26);
  switch (selection.track) {
    case "overlay":
      return `${name}: drag it in the picture or on the timeline. Alt-drag makes a copy.`;
    case "aroll":
      return `${name}: drag its ends to trim, or drag it to change the order`;
    case "transition":
      return `${name}: double-click to play it, drag its ends to change the length`;
    case "caption":
      return "Drag the ends to change when these words show";
    case "audio":
      return `${name}: drag its ends to trim. Alt-drag makes a copy.`;
  }
}

function Saved() {
  const saved = useProjectStore((state) => state.savedAt !== null);
  return <span className="flex shrink-0 items-center gap-1">{saved ? <Check className="size-3.5 text-[#5fd38d]" aria-hidden="true" /> : <span className="size-1.5 rounded-full bg-[#ffc56b]" aria-hidden="true" />}{saved ? "Saved" : "Saving"}</span>;
}
