import { create } from "zustand";

export type TrackId = "aroll" | "overlay" | "caption" | "transition";
export type Selection = { track: TrackId; id: string } | null;

export const MIN_PX_PER_SECOND = 4;
export const MAX_PX_PER_SECOND = 160;

interface UiState {
  selection: Selection;
  /** Horizontal timeline scale. Null means "fit the whole video". */
  pxPerSecond: number | null;
}

export const useUiStore = create<UiState>()(() => ({ selection: null, pxPerSecond: null }));

export const select = (selection: Selection) => useUiStore.setState({ selection });
export const setTimelineScale = (pxPerSecond: number | null) => useUiStore.setState({ pxPerSecond });
