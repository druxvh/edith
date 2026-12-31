"use client";

import { Search } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { addChapter, addGraphic, addGraphicOnClip, addMarker, alternateFraming, applyRecipe, applyTransition, calmDown, deleteSelection, duplicateSelection, foldEveryLayer, freezeHere, insertBlank, jumpToEdit, moveToLayer, newLayers, openLibrary, removeEmpty, rippleTrim, selectAll, setEdgeHere, setSmooth, splitAtPlayhead } from "@/components/studio/actions";
import { applyEffect } from "@/components/studio/effect-actions";
import { focusPanel, focusTimelineItem } from "@/components/studio/getting-around";
import { describeScreen } from "@/components/studio/on-screen";
import { useKeys, type ActionId } from "@/components/studio/shortcuts";
import { followHere, studyFiles } from "@/components/directions/actions";
import { newMap } from "@/components/maps/actions";
import { newTemplate, putTemplateOn, takeTemplateOff, templateFromVideo } from "@/components/templates/actions";
import { zoomTimeline } from "@/components/timeline/timeline";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ROLE_NAMES } from "@/lib/edl/layers";
import { coversByItself } from "@/lib/edl/visibility";
import { EFFECT_TEMPLATES } from "@/lib/library/effects";
import { GRAPHICS } from "@/lib/library/graphics";
import { MOTION_TEMPLATES } from "@/lib/library/motion";
import { RECIPES } from "@/lib/library/recipes";
import { TRANSITIONS } from "@/lib/library/transitions";
import { cn } from "@/lib/utils";
import { openWorkspace, PANEL_IDS, PANELS, resetWorkspace, setPreference, WORKSPACES } from "@/store/layout-store";
import { togglePlayback } from "@/store/playback-store";
import { redo, undo } from "@/store/project-store";
import { useDirections } from "@/store/direction-store";
import { useTemplates } from "@/store/template-store";
import { setUi, useUiStore } from "@/store/ui-store";
import { LAYER_ROLES } from "@/types/timeline";

interface Command {
  name: string;
  group: string;
  keys?: ActionId;
  run: () => void;
}

const ACTIONS: Command[] = [
  { name: "Play or pause", group: "Playback", keys: "play", run: () => togglePlayback() },
  { name: "Next cut", group: "Playback", keys: "nextCut", run: () => jumpToEdit(1) },
  { name: "Previous cut", group: "Playback", keys: "previousCut", run: () => jumpToEdit(-1) },
  { name: "Split at the playhead", group: "Edit", keys: "split", run: splitAtPlayhead },
  { name: "Trim start to the playhead", group: "Edit", keys: "trimStart", run: () => rippleTrim("previous") },
  { name: "Trim end to the playhead", group: "Edit", keys: "trimEnd", run: () => rippleTrim("next") },
  { name: "Add a blank clip at the playhead", group: "Edit", keys: "blank", run: () => insertBlank() },
  { name: "Hold the picture still at the playhead", group: "Edit", keys: "freeze", run: () => freezeHere() },
  { name: "Make every cut smooth", group: "Edit", run: () => setSmooth(true) },
  { name: "Go back to hard cuts", group: "Edit", run: () => setSmooth(false) },
  { name: "Take back small cuts", group: "Edit", run: calmDown },
  { name: "Go closer on every other clip", group: "Edit", run: () => alternateFraming() },
  { name: "Shorten to the best parts", group: "Edit", run: () => setUi({ dialog: "shorten" }) },
  { name: "Delete the selection", group: "Edit", keys: "delete", run: deleteSelection },
  { name: "Duplicate the selection", group: "Edit", keys: "duplicate", run: duplicateSelection },
  { name: "Select every graphic and sound", group: "Edit", keys: "selectAll", run: selectAll },
  { name: "Undo", group: "Edit", keys: "undo", run: undo },
  { name: "Redo", group: "Edit", keys: "redo", run: redo },
  ...LAYER_ROLES.map((role): Command => ({ name: `Add a layer: ${ROLE_NAMES[role]}`, group: "Layers", ...(role === "graphics" && { keys: "layer" }), run: () => newLayers(role) })),
  { name: "Add a layer behind the video", group: "Layers", run: () => newLayers("graphics", { place: "behind" }) },
  { name: "Fold all layers but the video", group: "Layers", run: () => foldEveryLayer(true) },
  { name: "Unfold all layers", group: "Layers", run: () => foldEveryLayer(false) },
  { name: "Remove empty layers", group: "Layers", run: removeEmpty },
  ...(["small", "medium", "large"] as const).map((rows): Command => ({ name: `Timeline rows: ${rows}`, group: "Layers", run: () => setPreference({ rows }) })),
  { name: "Record a voice-over", group: "Sound", run: () => setUi({ recorder: true }) },
  { name: "Add or remove a marker", group: "Edit", keys: "marker", run: addMarker },
  { name: "Start a chapter at the playhead", group: "Edit", keys: "chapter", run: addChapter },
  { name: "Reframe the clip", group: "Preview", run: () => setUi({ reframing: true }) },
  { name: "Show safe margins", group: "Preview", run: () => setUi({ safeMargins: !useUiStore.getState().safeMargins }) },
  { name: "Show the whole timeline", group: "Timeline", keys: "zoomFit", run: () => zoomTimeline("fit") },
  { name: "Zoom the timeline in", group: "Timeline", keys: "zoomIn", run: () => zoomTimeline("in") },
  { name: "Zoom the timeline out", group: "Timeline", keys: "zoomOut", run: () => zoomTimeline("out") },
  { name: "Browse brand templates", group: "Library", run: () => openLibrary("templates") },
  { name: "Make a map", group: "Project", run: () => newMap() },
  { name: "Look around a street", group: "Project", run: () => newMap("look_around") },
  { name: "Browse directions", group: "Library", run: () => openLibrary("directions") },
  { name: "Study a video or picture you like", group: "Project", run: () => studyFiles() },
  { name: "Make a new brand template", group: "Project", run: newTemplate },
  { name: "Save this video as a brand template", group: "Project", run: templateFromVideo },
  { name: "Take the brand template off this video", group: "Project", run: takeTemplateOff },
  { name: "Browse transitions", group: "Library", run: () => openLibrary("transitions") },
  { name: "Browse motion graphics", group: "Library", run: () => openLibrary("motion") },
  { name: "Browse effects", group: "Library", run: () => openLibrary("effects") },
  { name: "Browse caption styles", group: "Library", run: () => openLibrary("captions") },
  { name: "Browse recipes", group: "Library", run: () => openLibrary("recipes") },
  { name: "Export the video", group: "Project", run: () => setUi({ mode: "export" }) },
  { name: "Settings", group: "Project", run: () => setUi({ dialog: "settings" }) },
  { name: "Keyboard shortcuts", group: "Project", keys: "shortcuts", run: () => setUi({ dialog: "shortcuts" }) },
  { name: "Accessibility settings", group: "Project", run: () => setUi({ dialog: "settings", settingsPage: "Accessibility" }) },
  { name: "Check whether everyone can follow the video", group: "Project", run: () => setUi({ dialog: "check" }) },
  { name: "Say what is on screen now", group: "Preview", keys: "describe", run: describeScreen },
  { name: "Move the selected item to the layer above", group: "Edit", keys: "layerUp", run: () => moveToLayer(-1) },
  { name: "Move the selected item to the layer below", group: "Edit", keys: "layerDown", run: () => moveToLayer(1) },
  { name: "Start the selected item at the playhead", group: "Edit", keys: "startHere", run: () => setEdgeHere("start") },
  { name: "End the selected item at the playhead", group: "Edit", keys: "endHere", run: () => setEdgeHere("end") },
  { name: "Go to the timeline’s items", group: "Timeline", keys: "toTimeline", run: focusTimelineItem },
  { name: "Put every panel back", group: "Layout", run: resetWorkspace },
];

function commands(): Command[] {
  return [
    ...ACTIONS,
    ...PANEL_IDS.map((id) => ({ name: `Show ${PANELS[id]}`, group: "Panels", run: () => focusPanel(id) })),
    ...WORKSPACES.map((w) => ({ name: `Layout: ${w.name}`, group: "Layout", run: () => openWorkspace(w.id) })),
    ...useDirections.getState().directions.map((d) => ({ name: `Direction: ${d.name}`, group: "Directions", run: () => void followHere(d, { ask: false }) })),
    ...useTemplates.getState().templates.map((t) => ({ name: `Template: ${t.name}`, group: "Templates", run: () => putTemplateOn(t) })),
    ...RECIPES.map((r) => ({ name: `Recipe: ${r.name}`, group: "Recipes", run: () => applyRecipe(r.id) })),
    ...[...GRAPHICS, ...MOTION_TEMPLATES].map((g) => ({ name: `Add ${g.name}`, group: g.category, run: () => addGraphic(g) })),
    ...[...GRAPHICS, ...MOTION_TEMPLATES].filter((g) => coversByItself(g.block)).map((g) => ({ name: `Add ${g.name} on a clip of its own`, group: g.category, run: () => addGraphicOnClip(g) })),
    ...EFFECT_TEMPLATES.map((t) => ({ name: `Effect: ${t.name}`, group: t.group, run: () => applyEffect(t) })),
    ...TRANSITIONS.map((t) => ({ name: `Transition: ${t.name}`, group: "Transitions", run: () => applyTransition(t) })),
  ];
}

function Keys({ of }: { of?: ActionId }) {
  const { shown } = useKeys(of);
  return shown ? <kbd className="shrink-0 rounded-[5px] bg-white/10 px-1.5 py-0.5 font-sans text-[0.6875rem]">{shown}</kbd> : null;
}

/** Everything the editor can do, by name. Opens with the / key. */
export function CommandPalette() {
  const open = useUiStore((state) => state.dialog === "commands");
  return (
    <Dialog open={open} onOpenChange={(next) => !next && setUi({ dialog: null })}>
      <DialogContent showCloseButton={false} className="top-[18%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">Commands</DialogTitle>
        <DialogDescription className="sr-only">Type to find anything the editor can do</DialogDescription>
        {open ? <Finder /> : null}
      </DialogContent>
    </Dialog>
  );
}

function Finder() {
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const wanted = useDeferredValue(query.trim().toLowerCase());
  const all = useMemo(() => commands(), []);
  const list = useRef<HTMLDivElement>(null);
  const found = useMemo(() => {
    if (!wanted) return ACTIONS;
    const parts = wanted.split(/\s+/);
    const score = ({ name, group }: Command) => {
      const text = name.toLowerCase();
      if (!parts.every((part) => `${text} ${group.toLowerCase()}`.includes(part))) return -1;
      return (text.startsWith(wanted) ? 3 : 0) + (text.includes(` ${wanted}`) ? 2 : 0) + (text.includes(wanted) ? 1 : 0);
    };
    return all.map((command) => ({ command, rank: score(command) })).filter(({ rank }) => rank >= 0).sort((a, b) => b.rank - a.rank).slice(0, 40).map(({ command }) => command);
  }, [wanted, all]);
  const chosen = Math.min(at, found.length - 1);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [chosen]);

  const run = (command: Command | undefined) => {
    if (!command) return;
    setUi({ dialog: null });
    // After the dialog has given focus back, so a command that moves focus wins.
    setTimeout(command.run);
  };
  return (
    <>
      <div className="flex h-12 items-center gap-2.5 border-b px-4">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls="edith-commands"
          aria-activedescendant={found[chosen] ? `command-${chosen}` : undefined}
          value={query}
          placeholder="Find a command, a graphic or a transition"
          aria-label="Find a command"
          onChange={(event) => {
            setQuery(event.target.value);
            setAt(0);
          }}
          onKeyDown={(event) => {
            const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
            if (step) {
              event.preventDefault();
              setAt((chosen + step + found.length) % Math.max(1, found.length));
            } else if (event.key === "Enter") {
              event.preventDefault();
              run(found[chosen]);
            }
          }}
          className="h-full flex-1 bg-transparent text-[0.9375rem] text-white outline-none placeholder:text-muted-foreground"
        />
      </div>
      <div ref={list} id="edith-commands" role="listbox" aria-label="Commands" className="thin-scroll max-h-[min(24rem,52dvh)] overflow-y-auto p-1.5">
        {found.map((command, i) => (
          <div
            key={`${command.group}-${command.name}-${i}`}
            id={`command-${i}`}
            role="option"
            aria-selected={i === chosen}
            onPointerMove={() => i !== chosen && setAt(i)}
            onClick={() => run(command)}
            className={cn("flex h-9 items-center gap-3 rounded-md px-3", i === chosen ? "bg-white/12 text-white" : "text-foreground/85")}
          >
            <span className="min-w-0 flex-1 truncate">{command.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{command.group}</span>
            <Keys of={command.keys} />
          </div>
        ))}
        {found.length === 0 ? <p className="px-3 py-8 text-center text-muted-foreground">Nothing matches “{query}”</p> : null}
      </div>
    </>
  );
}
