"use client";

import { copySelection, deleteSelection, duplicateSelection, paste, rippleTrim, splitAtPlayhead } from "@/components/studio/actions";
import { cutAt } from "@/components/timeline/drag";
import { ContextMenuItem, ContextMenuSeparator, ContextMenuSub } from "@/components/ui/context-menu";
import { applyToAllSegments, mergeCaption, resetTransform, setAllTransitions, setSpeed } from "@/lib/edl/edit";
import { currentFrame } from "@/store/playback-store";
import { editProject, useProjectStore } from "@/store/project-store";
import { openLibrary, useUiStore } from "@/store/ui-store";

/** Right-click choices for whatever is selected on the timeline. */
export function BlockMenu() {
  const selection = useUiStore((state) => state.selection);
  const clipboard = useUiStore((state) => state.clipboard);
  const project = useProjectStore((state) => state.project)!;
  if (!selection) {
    return (
      <>
        <ContextMenuItem disabled={!clipboard} shortcut="⌘V" onSelect={() => paste()}>Paste at playhead</ContextMenuItem>
        <ContextMenuItem shortcut="⌘K" onSelect={splitAtPlayhead}>Split at playhead</ContextMenuItem>
      </>
    );
  }
  const { track, id } = selection;
  const remove = <ContextMenuItem shortcut="⌫" onSelect={deleteSelection}>Delete</ContextMenuItem>;

  if (track === "aroll") {
    return (
      <>
        <ContextMenuItem shortcut="⌘K" onSelect={splitAtPlayhead}>Split at playhead</ContextMenuItem>
        <ContextMenuItem shortcut="Q" onSelect={() => rippleTrim("previous")}>Trim start to playhead</ContextMenuItem>
        <ContextMenuItem shortcut="W" onSelect={() => rippleTrim("next")}>Trim end to playhead</ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuSub label="Speed">
          {[0.5, 0.75, 1, 1.25, 1.5, 2].map((speed) => (
            <ContextMenuItem key={speed} onSelect={() => editProject((p) => setSpeed(p, id, speed))}>{speed * 100}%</ContextMenuItem>
          ))}
        </ContextMenuSub>
        <ContextMenuItem onSelect={() => openLibrary("colour")}>Choose a colour look</ContextMenuItem>
        <ContextMenuItem onSelect={() => editProject((p) => applyToAllSegments(p, id, "grade"))}>Use this colour on every clip</ContextMenuItem>
        <ContextMenuSeparator />
        {remove}
      </>
    );
  }
  if (track === "transition") {
    const transition = project.transitions.find((t) => t.id === id);
    return (
      <>
        <ContextMenuItem onSelect={() => openLibrary("transitions")}>Change transition</ContextMenuItem>
        <ContextMenuItem
          onSelect={() => {
            if (!transition) return;
            const { kind, direction, ease, intensity, color, durationInFrames } = transition;
            editProject((p) => setAllTransitions(p, { kind, direction, ease, intensity, color, durationInFrames }));
          }}
        >
          Use this on every transition
        </ContextMenuItem>
        <ContextMenuSeparator />
        {remove}
      </>
    );
  }
  if (track === "caption") {
    return (
      <>
        <ContextMenuItem shortcut="⌘K" onSelect={splitAtPlayhead}>Split at playhead</ContextMenuItem>
        <ContextMenuItem onSelect={() => editProject((p) => mergeCaption(p, id))}>Join with next caption</ContextMenuItem>
        <ContextMenuSeparator />
        {remove}
      </>
    );
  }
  return (
    <>
      <ContextMenuItem shortcut="⌘C" onSelect={() => copySelection()}>Copy</ContextMenuItem>
      <ContextMenuItem disabled={!clipboard} shortcut="⌘V" onSelect={() => paste()}>Paste at playhead</ContextMenuItem>
      <ContextMenuItem shortcut="⌘D" onSelect={duplicateSelection}>Duplicate</ContextMenuItem>
      {track === "overlay" ? (
        <>
          <ContextMenuItem onSelect={() => cutAt("overlay", id, currentFrame())}>Split at playhead</ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem onSelect={() => openLibrary("animations")}>Choose an animation</ContextMenuItem>
          <ContextMenuItem onSelect={() => editProject((p) => resetTransform(p, id))}>Reset position and keyframes</ContextMenuItem>
        </>
      ) : null}
      <ContextMenuSeparator />
      {remove}
    </>
  );
}
