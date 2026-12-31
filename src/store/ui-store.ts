import { create } from "zustand";
import type { JobId } from "@/lib/ai/jobs";
import type { BlockRef, EffectSeed } from "@/lib/edl/edit";
import type { EditDirection } from "@/types/direction";
import type { BrandTemplate } from "@/types/template";
import type { AudioBlock, OverlayBlock, TimelineProject } from "@/types/timeline";

export type TrackId = BlockRef["track"];
/** What the properties panel is about: something on the timeline, or a whole layer. */
export type Selection = BlockRef | { track: "layer"; id: string } | null;
export type Tool = "select" | "razor";
export type LibrarySection = "templates" | "directions" | "graphics" | "motion" | "effects" | "transitions" | "animations" | "colour" | "camera" | "layouts" | "captions" | "sounds" | "looks" | "recipes";
/** Copied blocks keep their distances, measured from the first one. */
export interface Clipboard {
  overlays: OverlayBlock[];
  audio: AudioBlock[];
}

export const MAX_PX_PER_SECOND = 240;

export type Mode = "edit" | "chat" | "export";
interface UiState {
  mode: Mode;
  /** An earlier version of the video that is shown for a moment, to compare. */
  peek: TimelineProject | null;
  selection: Selection;
  /** Blocks selected along with `selection`. Moving, copying and deleting act on all of them. */
  extra: BlockRef[];
  /** What the pointer is over, on the timeline or the canvas, so the other one can show it. */
  hover: BlockRef | null;
  /** The timeline item the keyboard is on. Tab stops at this one only, and arrow keys reach the rest. */
  cursor: BlockRef | null;
  /** The same for the layers’ names. */
  layerCursor: string | null;
  tool: Tool;
  snapping: boolean;
  /** Dragging the picture moves the clip inside its frame. Off, so a stray drag changes nothing. */
  reframing: boolean;
  section: LibrarySection;
  clipboard: Clipboard | null;
  /** Copied effects, ready to be put on something else. */
  effectClipboard: EffectSeed[] | null;
  /** The effect that was added last. Properties opens it, because it is the one to be tuned. */
  freshEffect: string | null;
  /** Where a click on an effect in the library puts it. */
  effectPlace: "selected" | "block" | "video";
  /** Horizontal timeline scale. Null means "fit the whole video". */
  pxPerSecond: number | null;
  /** Scale held still during a drag, so a "fit" timeline does not rescale under the pointer. */
  dragPxPerSecond: number | null;
  /** Program monitor size: a fraction, or null to fit. */
  zoom: number | null;
  safeMargins: boolean;
  dialog: "settings" | "shortcuts" | "commands" | "check" | "shorten" | null;
  /** The voice-over recorder, which floats over the editor. */
  recorder: boolean;
  /** Opens Settings on a certain page, when something sent the person there. */
  settingsPage: string | null;
  /** The job that page should open, such as listening or directing. */
  settingsJob: JobId | null;
  /** The layer whose name is being typed. */
  renaming: string | null;
  /** The marker whose name and settings are open. */
  marker: string | null;
  /** The brand template that is open for editing. A new one is only kept once it is saved. */
  template: BrandTemplate | null;
  /** The direction that is open on the board, or references waiting to be studied for a new one. */
  direction: { open: EditDirection } | { study: File[] } | null;
  /** The map or the 360° view that is open in its studio, by the id of its graphic. */
  studio: string | null;
}

const initial: UiState = {
  mode: "edit",
  peek: null,
  selection: null,
  extra: [],
  hover: null,
  cursor: null,
  layerCursor: null,
  tool: "select",
  snapping: true,
  reframing: false,
  section: "graphics",
  clipboard: null,
  effectClipboard: null,
  freshEffect: null,
  effectPlace: "selected",
  pxPerSecond: null,
  dragPxPerSecond: null,
  zoom: null,
  safeMargins: false,
  dialog: null,
  recorder: false,
  settingsPage: null,
  settingsJob: null,
  renaming: null,
  marker: null,
  template: null,
  direction: null,
  studio: null,
};
export const useUiStore = create<UiState>()(() => initial);

export const setUi = (patch: Partial<UiState>) => useUiStore.setState(patch);

export const sameRef = (a: { track: string; id: string } | null | undefined, b: { track: string; id: string } | null | undefined) => a?.id === b?.id && a?.track === b?.track;
export const select = (selection: Selection, extra: BlockRef[] = []) =>
  useUiStore.setState((state) => ({ selection, extra: extra.filter((ref) => !sameRef(ref, selection)), reframing: state.reframing && selection?.track === "aroll" }));

/** Every selected block. A selected layer is not a block, so it does not count. */
export const selectedRefs = (state: Pick<UiState, "selection" | "extra"> = useUiStore.getState()): BlockRef[] =>
  state.selection && state.selection.track !== "layer" ? [state.selection, ...state.extra] : [];

/** Adds a block to the selection, or takes it out again. */
export function toggleSelected(ref: BlockRef): void {
  const refs = selectedRefs();
  const without = refs.filter((r) => !sameRef(r, ref));
  if (without.length < refs.length) select(without[0] ?? null, without.slice(1));
  else select(ref, refs);
}

/** Lets go of whatever is no longer there, as when adding it was undone. */
export function dropMissing(exists: (selection: NonNullable<Selection>) => boolean): void {
  const { selection, extra, hover, cursor, layerCursor } = useUiStore.getState();
  if (hover && !exists(hover)) useUiStore.setState({ hover: null });
  if (cursor && !exists(cursor)) useUiStore.setState({ cursor: null });
  if (layerCursor && !exists({ track: "layer", id: layerCursor })) useUiStore.setState({ layerCursor: null });
  if (!selection && extra.length === 0) return;
  const left = extra.filter(exists);
  const kept = selection && exists(selection) ? selection : (left.shift() ?? null);
  if (kept !== selection || left.length !== extra.length) select(kept, left);
}

export const setHover = (hover: BlockRef | null) => {
  if (!sameRef(useUiStore.getState().hover, hover)) useUiStore.setState({ hover });
};

/** Whether Tab stops at this item: where the keyboard was last, else the selected one, else the first of all. */
export function isTabStop({ cursor, selection }: Pick<UiState, "cursor" | "selection">, ref: BlockRef, first: boolean): boolean {
  const at = cursor ?? (selection?.track === "layer" ? null : selection);
  return at ? sameRef(at, ref) : first;
}
export const setTimelineScale = (pxPerSecond: number | null) => useUiStore.setState({ pxPerSecond });
/** Per-edit state goes back to its start when another project opens. */
export const resetUi = () => useUiStore.setState({ mode: "edit", peek: null, selection: null, extra: [], hover: null, cursor: null, layerCursor: null, tool: "select", reframing: false, pxPerSecond: null, dragPxPerSecond: null, zoom: null, renaming: null, recorder: false });
