import type { DragEvent } from "react";
import type { CameraMove, Look, LoopKind, MotionKind, Stage } from "@/types/timeline";

/** What is being dragged out of the library. Browsers hide drag data until the drop, so it is kept here. */
export type LibraryItem =
  | { kind: "graphic"; id: string }
  | { kind: "effect"; id: string }
  | { kind: "transition"; id: string }
  | { kind: "sound"; id: string }
  | { kind: "look"; look: Look }
  | { kind: "move"; move: CameraMove }
  | { kind: "stage"; stage: Stage }
  | { kind: "motion"; edge: "in" | "out"; motion: MotionKind }
  | { kind: "loop"; loop: LoopKind };

let held: LibraryItem | null = null;
export const heldItem = () => held;

export const draggable = (item: LibraryItem) => ({
  draggable: true,
  onDragStart: (event: DragEvent) => {
    held = item;
    event.dataTransfer.effectAllowed = "copy";
    event.dataTransfer.setData("text/plain", "");
  },
  onDragEnd: () => {
    held = null;
  },
});
