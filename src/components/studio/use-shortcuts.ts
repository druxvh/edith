import { useEffect } from "react";
import { addGraphic, addMarker, copySelection, deleteSelection, duplicateSelection, jumpToEdit, newLayers, nudgeSelection, paste, rippleTrim, selectAll, splitAtPlayhead } from "@/components/studio/actions";
import { zoomTimeline } from "@/components/timeline/timeline";
import { GRAPHICS } from "@/lib/library/graphics";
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

export function useShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { key, shiftKey, altKey, target } = event;
      if (event.defaultPrevented) return;
      if (key === "Escape" && target instanceof HTMLElement && target.matches("input, textarea") && !target.closest('[role="dialog"]')) {
        target.blur();
        return;
      }
      if (target instanceof Element && ownsKeys(target, key)) return;
      if (useUiStore.getState().mode !== "edit") return;
      const command = event.metaKey || event.ctrlKey;
      const lower = key.toLowerCase();

      if (command) {
        if (lower === "z") (shiftKey ? redo : undo)();
        else if (lower === "y") redo();
        else if (lower === "k") splitAtPlayhead();
        else if (lower === "d") duplicateSelection();
        else if (lower === "a") selectAll();
        else if (lower === "c") {
          // Leave the browser's own copy alone when nothing of ours is selected.
          if (window.getSelection()?.toString() || !copySelection()) return;
        } else if (lower === "v") paste();
        else return;
        event.preventDefault();
        return;
      }

      const stride = shiftKey ? 10 : 1;
      const { playing } = usePlaybackStore.getState();
      const last = (useProjectStore.getState().project?.durationInFrames ?? 1) - 1;
      const actions: Record<string, () => void> = {
        " ": () => togglePlayback(event),
        k: () => togglePlayback(event),
        l: () => playing || togglePlayback(event),
        j: () => stepBy(-30),
        ArrowLeft: () => (altKey ? nudgeSelection : stepBy)(-stride),
        ArrowRight: () => (altKey ? nudgeSelection : stepBy)(stride),
        ArrowUp: () => jumpToEdit(-1),
        ArrowDown: () => jumpToEdit(1),
        Home: () => seekTo(0),
        End: () => seekTo(last),
        Delete: deleteSelection,
        Backspace: deleteSelection,
        Escape: () => {
          const { tool, reframing } = useUiStore.getState();
          if (reframing) setUi({ reframing: false });
          else if (tool === "razor") setUi({ tool: "select" });
          else select(null);
        },
        F2: () => {
          const { selection } = useUiStore.getState();
          if (selection?.track === "layer") setUi({ renaming: selection.id });
        },
        v: () => setUi({ tool: "select" }),
        c: () => setUi({ tool: "razor" }),
        t: () => addGraphic(TEXT),
        s: () => setUi({ snapping: !useUiStore.getState().snapping }),
        m: addMarker,
        n: () => newLayers("graphics"),
        q: () => rippleTrim("previous"),
        w: () => rippleTrim("next"),
        "+": () => zoomTimeline("in"),
        "=": () => zoomTimeline("in"),
        "-": () => zoomTimeline("out"),
        "\\": () => zoomTimeline("fit"),
        "?": () => setUi({ dialog: "shortcuts" }),
        "/": () => setUi({ dialog: "commands" }),
      };
      const action = actions[key] ?? (altKey ? undefined : actions[lower]);
      if (!action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
