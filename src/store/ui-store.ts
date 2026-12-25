import { create } from "zustand";

export type TrackId = "aroll" | "overlay" | "caption" | "transition";
export type Selection = { track: TrackId; id: string } | null;

export const MAX_PX_PER_SECOND = 160;

interface UiState {
  selection: Selection;
  /** Horizontal timeline scale. Null means "fit the whole video". */
  pxPerSecond: number | null;
  /** Scale held still during a drag, so a "fit" timeline does not rescale under the pointer. */
  dragPxPerSecond: number | null;
}

export const useUiStore = create<UiState>()(() => ({ selection: null, pxPerSecond: null, dragPxPerSecond: null }));

export const select = (selection: Selection) => useUiStore.setState({ selection });
export const setTimelineScale = (pxPerSecond: number | null) => useUiStore.setState({ pxPerSecond });
