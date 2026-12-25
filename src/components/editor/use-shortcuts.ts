import { useEffect } from "react";
import { deleteSelection, nudgeSelection, splitAtPlayhead } from "@/components/editor/actions";
import { seekTo, stepBy, togglePlayback } from "@/store/playback-store";
import { redo, undo, useProjectStore } from "@/store/project-store";
import { select } from "@/store/ui-store";

/** Fields and widgets that already give these keys a meaning of their own. */
function ownsKeys(target: Element, key: string): boolean {
  if (target.closest('[role="dialog"], [role="menu"], [role="listbox"]')) return true;
  if (target.matches('input[type="range"]')) return key !== " ";
  if (target.matches('input, textarea, select, [contenteditable="true"]')) return true;
  if (key.startsWith("Arrow") || key === "Home" || key === "End") return target.matches('[role="slider"], [role="radio"], [role="combobox"]');
  // Keyboard users press Space on a focused button; after a mouse click it should still mean play.
  if (key === " ") return target.matches('button:focus-visible, a:focus-visible, [role="combobox"]:focus-visible');
  return false;
}

export function useShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { key, shiftKey, altKey } = event;
      if (key === "Escape" && event.target instanceof HTMLElement && event.target.matches("aside input, aside textarea, header input")) {
        event.target.blur();
        return;
      }
      if (event.defaultPrevented || (event.target instanceof Element && ownsKeys(event.target, key))) return;
      const command = event.metaKey || event.ctrlKey;
      const lower = key.toLowerCase();

      if (command) {
        if (lower === "z") (shiftKey ? redo : undo)();
        else if (lower === "y") redo();
        else return;
        event.preventDefault();
        return;
      }

      const stride = shiftKey ? 10 : 1;
      if (key === " ") togglePlayback(event);
      else if (key === "ArrowLeft") (altKey ? nudgeSelection : stepBy)(-stride);
      else if (key === "ArrowRight") (altKey ? nudgeSelection : stepBy)(stride);
      else if (key === "Home") seekTo(0);
      else if (key === "End") seekTo((useProjectStore.getState().project?.durationInFrames ?? 1) - 1);
      else if (key === "Delete" || key === "Backspace") deleteSelection();
      else if (key === "Escape") select(null);
      else if (lower === "s" && !altKey) splitAtPlayhead();
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
