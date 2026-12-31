import { useEffect } from "react";
import { addGraphic, addChapter, addMarker, copySelection, deleteSelection, duplicateSelection, freezeHere, insertBlank, jumpToEdit, moveToLayer, newLayers, nudgeSelection, paste, resizeSelection, rippleTrim, selectAll, setEdgeHere, splitAtPlayhead } from "@/components/studio/actions";
import { cyclePanels, focusTimelineItem } from "@/components/studio/getting-around";
import { describeScreen } from "@/components/studio/on-screen";
import { bindings, comboOf, type ActionId } from "@/components/studio/shortcuts";
import { zoomTimeline } from "@/components/timeline/timeline";
import { GRAPHICS } from "@/lib/library/graphics";
import { useComfort } from "@/store/comfort-store";
import { seekTo, stepBy, togglePlayback, usePlaybackStore } from "@/store/playback-store";
import { redo, undo, useProjectStore } from "@/store/project-store";
import { select, setUi, useUiStore } from "@/store/ui-store";

/** Fields and widgets that already give these keys a meaning of their own. */
function ownsKeys(target: Element, key: string): boolean {
  if (target.closest('[role="dialog"], [role="menu"], [role="listbox"]')) return true;
  if (target.matches('input[type="range"], input[type="radio"], input[type="color"]')) return key.startsWith("Arrow") || key === "Home" || key === "End";
  if (target.matches('input, textarea, select, [contenteditable="true"]')) return true;
  if (key.startsWith("Arrow") || key === "Home" || key === "End") return target.matches('[role="spinbutton"], [role="radio"], [role="tab"], [role="combobox"]');
  // Keyboard users press Space on a focused button; after a mouse click it should still mean play.
  if (key === " ") return target.matches('button:focus-visible, a:focus-visible, [role="combobox"]:focus-visible');
  return false;
}

const TEXT = GRAPHICS.find((g) => g.name === "Plain text")!;

/** What each shortcut does. Returning false leaves the key to the browser. */
const IN_CHAT = new Set<ActionId>(["play", "frameBack", "frameOn", "tenBack", "tenOn", "start", "end", "undo", "redo", "describe"]);

const RUN: Record<ActionId, (event: KeyboardEvent) => unknown> = {
  commands: () => setUi({ dialog: "commands" }),
  shortcuts: () => setUi({ dialog: "shortcuts" }),
  describe: describeScreen,
  play: (event) => togglePlayback(event),
  forward: (event) => usePlaybackStore.getState().playing || togglePlayback(event),
  backSecond: () => stepBy(-(useProjectStore.getState().project?.fps ?? 30)),
  frameBack: () => stepBy(-1),
  frameOn: () => stepBy(1),
  tenBack: () => stepBy(-10),
  tenOn: () => stepBy(10),
  previousCut: () => jumpToEdit(-1),
  nextCut: () => jumpToEdit(1),
  start: () => seekTo(0),
  end: () => seekTo((useProjectStore.getState().project?.durationInFrames ?? 1) - 1),
  select: () => setUi({ tool: "select" }),
  razor: () => setUi({ tool: "razor" }),
  text: () => addGraphic(TEXT),
  snapping: () => setUi({ snapping: !useUiStore.getState().snapping }),
  marker: addMarker,
  chapter: addChapter,
  layer: () => newLayers("graphics"),
  escape: () => {
    const { tool, reframing } = useUiStore.getState();
    if (reframing) setUi({ reframing: false });
    else if (tool === "razor") setUi({ tool: "select" });
    else select(null);
  },
  undo,
  redo,
  split: splitAtPlayhead,
  trimStart: () => rippleTrim("previous"),
  trimEnd: () => rippleTrim("next"),
  blank: () => insertBlank(),
  freeze: () => freezeHere(),
  delete: deleteSelection,
  // The browser's own copy is left alone when nothing of ours is selected.
  copy: () => (window.getSelection()?.toString() ? false : copySelection()),
  paste: () => paste(),
  duplicate: duplicateSelection,
  selectAll,
  rename: () => {
    const { selection } = useUiStore.getState();
    if (selection?.track === "layer") setUi({ renaming: selection.id });
  },
  earlier: () => nudgeSelection(-1),
  later: () => nudgeSelection(1),
  muchEarlier: () => nudgeSelection(-10),
  muchLater: () => nudgeSelection(10),
  layerUp: () => moveToLayer(-1),
  layerDown: () => moveToLayer(1),
  startHere: () => setEdgeHere("start"),
  endHere: () => setEdgeHere("end"),
  shorter: () => resizeSelection(-1),
  longer: () => resizeSelection(1),
  muchShorter: () => resizeSelection(-10),
  muchLonger: () => resizeSelection(10),
  zoomIn: () => zoomTimeline("in"),
  zoomOut: () => zoomTimeline("out"),
  zoomFit: () => zoomTimeline("fit"),
  nextPanel: () => cyclePanels(1),
  previousPanel: () => cyclePanels(-1),
  toTimeline: focusTimelineItem,
};

export function useShortcuts(): void {
  useEffect(() => {
    let map = bindings();
    const forget = useComfort.subscribe((state) => {
      map = bindings(state);
    });
    const onKeyDown = (event: KeyboardEvent) => {
      const { key, target } = event;
      if (event.defaultPrevented) return;
      if (key === "Escape" && target instanceof HTMLElement && target.matches("input, textarea") && !target.closest('[role="dialog"]')) {
        target.blur();
        return;
      }
      if (target instanceof Element && ownsKeys(target, key)) return;
      // A window that lies over the editor has the keys to itself, wherever in it the focus happens to be.
      if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return;
      const { mode } = useUiStore.getState();
      // Letters go into the message there, see the composer.
      if (mode === "chat" && key.length === 1 && key !== " " && !event.metaKey && !event.ctrlKey && !event.altKey) return;
      const combo = comboOf(event);
      const id = combo && map.get(combo);
      // While talking there is nothing selected and no tool in hand, so only moving about and going back make sense.
      if (mode === "export" || (mode === "chat" && id && !IN_CHAT.has(id))) return;
      if (!id || RUN[id](event) === false) return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      forget();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);
}
