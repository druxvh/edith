import { useCallback, useSyncExternalStore } from "react";
import { useComfort } from "@/store/comfort-store";

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", notify);
      return () => list.removeEventListener("change", notify);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Whether things should keep still: the choice made in Settings, else the computer's own. */
export function useReducedMotion(): boolean {
  const system = useMediaQuery("(prefers-reduced-motion: reduce)");
  const choice = useComfort((state) => state.motion);
  return choice === "less" || (choice === "system" && system);
}
