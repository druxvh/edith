"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { followHere } from "@/components/directions/actions";
import { Board, BoardFooter } from "@/components/directions/board";
import { StudyView } from "@/components/directions/study-view";
import { useJob } from "@/components/settings/model-status";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { rememberedOf } from "@/lib/direction/words";
import { saveDirection } from "@/store/direction-store";
import { updateChat, useProjectStore } from "@/store/project-store";
import { setUi, useUiStore } from "@/store/ui-store";
import type { EditDirection } from "@/types/direction";

/** Where a direction is made and changed. `onUse` is what happens with it on a page that has no open video. */
export function DirectionDialog({ onUse, useLabel }: { onUse?: (direction: EditDirection) => void; useLabel?: string }) {
  const open = useUiStore((state) => state.direction);
  const [asking, setAsking] = useState(false);
  /** Something would be lost by closing. */
  const unsaved = useRef(false);
  const close = () => {
    setAsking(false);
    unsaved.current = false;
    setUi({ direction: null });
  };
  return (
    <Dialog open={open !== null} onOpenChange={(next) => { if (next) return; if (unsaved.current) setAsking(true); else close(); }}>
      <DialogContent className="flex h-[min(800px,calc(100dvh-1.5rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(78rem,calc(100%-1.5rem))]" onEscapeKeyDown={(event) => { if (asking) { event.preventDefault(); setAsking(false); } }}>
        <DialogTitle className="flex h-11 shrink-0 items-center border-b px-4 text-sm font-semibold">Direction</DialogTitle>
        <DialogDescription className="sr-only">Study videos and pictures you like, and keep how they feel for your own edits</DialogDescription>
        {open ? <Inside key={"open" in open ? open.open.id : "study"} start={open} asking={asking} onStay={() => setAsking(false)} onUnsaved={(value) => { unsaved.current = value; }} onClose={close} onUse={onUse} useLabel={useLabel} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function Inside({ start, asking, onStay, onUnsaved, onClose, onUse, useLabel }: { start: { open: EditDirection } | { study: File[] }; asking: boolean; onStay: () => void; onUnsaved: (value: boolean) => void; onClose: () => void; onUse?: (direction: EditDirection) => void; useLabel?: string }) {
  const [direction, setDirection] = useState<EditDirection | null>("open" in start ? start.open : null);
  const editing = useProjectStore((state) => state.project !== null) && typeof location !== "undefined" && location.pathname.startsWith("/editor");
  const { connected } = useJob("chat");
  if (!direction) {
    return (
      <>
      <StudyView
        files={"study" in start ? start.study : []}
        onUnsaved={onUnsaved}
        onDone={(found, problem) => {
          setDirection(found);
          onUnsaved(true);
          if (problem) toast.warning("It was measured, but not read", { description: problem });
        }}
      />
      {asking ? (
        <div role="alert" className="flex shrink-0 flex-wrap items-center gap-2 border-t bg-panel px-4 py-3">
          <p className="min-w-0 flex-1 text-pretty">Close this? What you have chosen here is not kept.</p>
          <Button variant="outline" size="sm" onClick={onStay}>Stay here</Button>
          <Button variant="destructive" size="sm" onClick={onClose}>Close</Button>
        </div>
      ) : null}
      </>
    );
  }
  const save = (): EditDirection | null => {
    const named = { ...direction, name: direction.name.trim() || "My direction", updatedAt: Date.now() };
    if (saveDirection(named)) {
      // The open edit may follow it, and the chat should go by what it says now.
      if (useProjectStore.getState().chat.direction?.id === named.id) updateChat((chat) => ({ ...chat, direction: rememberedOf(named) }));
      return named;
    }
    toast.error("The browser has no room left for this direction. Delete an old edit and try again.");
    return null;
  };
  return (
    <>
      <Board direction={direction} onChange={(patch) => { setDirection((now) => now && { ...now, ...patch }); onUnsaved(true); }} />
      <BoardFooter
        readBy={direction.readBy}
        asking={asking}
        usable
        canUse={editing || onUse !== undefined}
        useLabel={editing ? "Save and edit like this" : (useLabel ?? "Save and use")}
        onStay={onStay}
        onDiscard={onClose}
        onSave={() => { const saved = save(); if (saved) { onClose(); toast.success(`Saved “${saved.name}”`); } }}
        onUse={() => { const saved = save(); if (!saved) return; onClose(); if (editing) void followHere(saved, { ask: connected }); else onUse?.(saved); }}
      />
    </>
  );
}
