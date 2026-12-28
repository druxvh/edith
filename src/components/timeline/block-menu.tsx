"use client";

import { ArrowDownToLine, ArrowUpToLine, ClipboardPaste, Copy, CopyPlus, Pencil, Play, Scissors, Shuffle, Snowflake, SquareDashed, Trash2 } from "lucide-react";
import { addTransitionInto, applyStage, applyTransitionEverywhere, bringForward, copySelection, deleteSelection, duplicateSelection, freezeHere, giveOwnClip, insertBlank, keepOn, moveToLayer, newLayer, openLibrary, openPanel, paste, replay, rippleTrim, setEdgeHere, splitAtPlayhead } from "@/components/studio/actions";
import { copyEffects, everyClipLike, pasteEffects } from "@/components/studio/effect-actions";
import { ContextMenuItem, ContextMenuSeparator, ContextMenuSub } from "@/components/ui/context-menu";
import { applyToAllSegments, canTransitionInto, clearEffects, effectsOf, mergeCaption, resetTransform, setSpeed } from "@/lib/edl/edit";
import { STAGE_NAMES } from "@/lib/edl/stage";
import { editProject, useProjectStore } from "@/store/project-store";
import { useUiStore } from "@/store/ui-store";
import { STAGES } from "@/types/timeline";

/** Right-click choices for whatever is selected. */
export function BlockMenu() {
  const selection = useUiStore((state) => state.selection);
  const several = useUiStore((state) => state.extra.length > 0);
  const clipboard = useUiStore((state) => state.clipboard);
  const effectClipboard = useUiStore((state) => state.effectClipboard);
  const project = useProjectStore((state) => state.project)!;
  const pasteItem = <ContextMenuItem disabled={!clipboard} shortcut="paste" onSelect={() => paste()}><ClipboardPaste />Paste at the playhead</ContextMenuItem>;
  const split = <ContextMenuItem shortcut="split" onSelect={splitAtPlayhead}><Scissors />Split at the playhead</ContextMenuItem>;
  const room = (
    <>
      <ContextMenuItem shortcut="blank" onSelect={() => insertBlank()}><SquareDashed />Add a blank clip here</ContextMenuItem>
      <ContextMenuItem shortcut="freeze" onSelect={() => freezeHere()}><Snowflake />Hold the picture here</ContextMenuItem>
    </>
  );
  if (!selection || selection.track === "layer") {
    return (
      <>
        {pasteItem}
        {split}
        {room}
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={() => newLayer("graphics")}>Add a graphics layer</ContextMenuItem>
        <ContextMenuItem onSelect={() => newLayer("sound")}>Add a sound layer</ContextMenuItem>
      </>
    );
  }
  const { track, id } = selection;
  const remove = <ContextMenuItem shortcut="delete" onSelect={deleteSelection}><Trash2 />Delete</ContextMenuItem>;
  const copies = (
    <>
      <ContextMenuItem shortcut="copy" onSelect={() => copySelection()}><Copy />Copy</ContextMenuItem>
      {pasteItem}
      <ContextMenuItem shortcut="duplicate" onSelect={duplicateSelection}><CopyPlus />Duplicate</ContextMenuItem>
    </>
  );
  if (several) return <>{copies}<ContextMenuSeparator />{remove}</>;
  const holds = track === "aroll" || track === "overlay" ? { on: track === "aroll" ? ("clip" as const) : ("graphic" as const), id } : null;
  const effects = holds ? (
    <ContextMenuSub label="Effects">
      <ContextMenuItem onSelect={() => openLibrary("effects")}>Add from the library</ContextMenuItem>
      <ContextMenuItem disabled={effectsOf(project, holds).length === 0} onSelect={() => copyEffects(holds)}>Copy effects</ContextMenuItem>
      <ContextMenuItem disabled={!effectClipboard} onSelect={() => pasteEffects([holds])}>Paste effects</ContextMenuItem>
      {holds.on === "clip" ? <ContextMenuItem disabled={effectsOf(project, holds).length === 0} onSelect={() => everyClipLike(id)}>Use on every clip</ContextMenuItem> : null}
      <ContextMenuItem disabled={effectsOf(project, holds).length === 0} onSelect={() => editProject((p) => clearEffects(p, holds))}>Remove all effects</ContextMenuItem>
    </ContextMenuSub>
  ) : null;
  const edit = <ContextMenuItem onSelect={() => openPanel("properties")}><Pencil />Edit in Properties</ContextMenuItem>;

  if (track === "aroll") {
    return (
      <>
        {edit}
        {split}
        <ContextMenuItem shortcut="trimStart" onSelect={() => rippleTrim("previous")}>Trim start to the playhead</ContextMenuItem>
        <ContextMenuItem shortcut="trimEnd" onSelect={() => rippleTrim("next")}>Trim end to the playhead</ContextMenuItem>
        {room}
        <ContextMenuItem disabled={!canTransitionInto(project, id) || project.transitions.some((t) => t.toSegmentId === id)} onSelect={() => addTransitionInto(id)}><Shuffle />Add a transition into it</ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuSub label="Speed">
          {[0.5, 0.75, 1, 1.25, 1.5, 2].map((speed) => <ContextMenuItem key={speed} onSelect={() => editProject((p) => setSpeed(p, id, speed))}>{speed * 100}%</ContextMenuItem>)}
        </ContextMenuSub>
        <ContextMenuSub label="Speaker layout">
          {STAGES.map((stage) => <ContextMenuItem key={stage} onSelect={() => applyStage(stage, id)}>{STAGE_NAMES[stage]}</ContextMenuItem>)}
        </ContextMenuSub>
        {effects}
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
        <ContextMenuItem onSelect={() => replay({ track, id })}><Play />Play it</ContextMenuItem>
        {edit}
        <ContextMenuItem onSelect={() => openLibrary("transitions")}>Choose another</ContextMenuItem>
        <ContextMenuItem disabled={!transition || transition.kind === "preset"} onSelect={() => transition && transition.kind !== "preset" && applyTransitionEverywhere({ ...transition, kind: transition.kind, frames: transition.durationInFrames })}>Use it on every cut</ContextMenuItem>
        <ContextMenuSeparator />
        {remove}
      </>
    );
  }
  if (track === "caption") {
    return (
      <>
        {edit}
        {split}
        <ContextMenuItem onSelect={() => editProject((p) => mergeCaption(p, id))}>Join with the next caption</ContextMenuItem>
        <ContextMenuSeparator />
        {remove}
      </>
    );
  }
  const block = track === "overlay" ? project.overlays.find((o) => o.id === id) : project.audio?.find((a) => a.id === id);
  return (
    <>
      {track === "overlay" ? <ContextMenuItem onSelect={() => replay({ track, id })}><Play />Play it</ContextMenuItem> : null}
      {edit}
      <ContextMenuSeparator />
      {copies}
      {split}
      <ContextMenuItem shortcut="startHere" onSelect={() => setEdgeHere("start")}>Start it at the playhead</ContextMenuItem>
      <ContextMenuItem shortcut="endHere" onSelect={() => setEdgeHere("end")}>End it at the playhead</ContextMenuItem>
      <ContextMenuItem onSelect={() => keepOn(track, id, block?.lasts ? undefined : "video")}>{block?.lasts ? "Give it a length of its own" : "Keep it on for the whole video"}</ContextMenuItem>
      {track === "overlay" && block && !block.lasts ? <ContextMenuItem onSelect={() => giveOwnClip(id)}>Let the talk wait for it</ContextMenuItem> : null}
      <ContextMenuSeparator />
      <ContextMenuItem shortcut="layerUp" onSelect={() => moveToLayer(-1)}>Move to the layer above</ContextMenuItem>
      <ContextMenuItem shortcut="layerDown" onSelect={() => moveToLayer(1)}>Move to the layer below</ContextMenuItem>
      {track === "overlay" ? (
        <>
          <ContextMenuSeparator />
          <ContextMenuItem onSelect={() => bringForward(id, "front")}><ArrowUpToLine />Bring to the front</ContextMenuItem>
          <ContextMenuItem onSelect={() => bringForward(id, "back")}><ArrowDownToLine />Send back</ContextMenuItem>
          {effects}
          <ContextMenuItem onSelect={() => openLibrary("animations")}>Choose an animation</ContextMenuItem>
          <ContextMenuItem onSelect={() => editProject((p) => resetTransform(p, id))}>Reset position and keyframes</ContextMenuItem>
        </>
      ) : null}
      <ContextMenuSeparator />
      {remove}
    </>
  );
}
