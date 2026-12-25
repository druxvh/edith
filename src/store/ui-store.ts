import { create } from "zustand";
import type { AudioBlock, OverlayBlock } from "@/types/timeline";

export type TrackId = "aroll" | "overlay" | "caption" | "transition" | "audio";
export type Selection = { track: TrackId; id: string } | null;
export type Tool = "select" | "razor" | "hand";
export type LeftTab = "library" | "transcript" | "director";
export type LibrarySection = "graphics" | "transitions" | "animations" | "colour" | "camera" | "captions" | "sounds" | "looks";
export type Clipboard = { track: "overlay"; block: OverlayBlock } | { track: "audio"; block: AudioBlock } | null;

export const MAX_PX_PER_SECOND = 240;

interface UiState {
  mode: "edit" | "export";
  selection: Selection;
  tool: Tool;
  snapping: boolean;
  leftTab: LeftTab;
  section: LibrarySection;
  clipboard: Clipboard;
  /** Horizontal timeline scale. Null means "fit the whole video". */
  pxPerSecond: number | null;
  /** Scale held still during a drag, so a "fit" timeline does not rescale under the pointer. */
  dragPxPerSecond: number | null;
  /** Program monitor size: a fraction, or null to fit. */
  zoom: number | null;
  safeMargins: boolean;
  dialog: "settings" | "shortcuts" | null;
  /** On small screens the properties share one panel with the library. */
  compactProperties: boolean;
}

const initial: UiState = {
  mode: "edit",
  selection: null,
  tool: "select",
  snapping: true,
  leftTab: "library",
  section: "graphics",
  clipboard: null,
  pxPerSecond: null,
  dragPxPerSecond: null,
  zoom: null,
  safeMargins: false,
  dialog: null,
  compactProperties: false,
};
export const useUiStore = create<UiState>()(() => initial);

export const setUi = (patch: Partial<UiState>) => useUiStore.setState(patch);
export const select = (selection: Selection) => useUiStore.setState({ selection });
export const setTimelineScale = (pxPerSecond: number | null) => useUiStore.setState({ pxPerSecond });
export const openLibrary = (section: LibrarySection) => useUiStore.setState({ leftTab: "library", section });
/** Per-edit state goes back to its start when another project opens. */
export const resetUi = () => useUiStore.setState({ mode: "edit", selection: null, tool: "select", pxPerSecond: null, dragPxPerSecond: null, zoom: null });
