import { create } from "zustand";
import { useComfort } from "@/store/comfort-store";

/** What a screen reader is told next. `count` goes up, so the same words twice in a row are still news. */
export const useAnnouncer = create<{ text: string; count: number }>()(() => ({ text: "", count: 0 }));

/** Says something without moving focus. Quiet when spoken updates are switched off. */
export function say(text: string): void {
  if (useComfort.getState().spoken && text) useAnnouncer.setState((state) => ({ text, count: state.count + 1 }));
}
