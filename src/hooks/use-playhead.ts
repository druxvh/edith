import { useEffect, useEffectEvent } from "react";
import { usePlaybackStore } from "@/store/playback-store";

/**
 * Runs `onFrame` now and on every frame without re-rendering the component.
 * This is the only way UI outside the player should follow the playhead.
 */
export function usePlayhead(onFrame: (frame: number) => void, deps: readonly unknown[] = []): void {
  const run = useEffectEvent(onFrame);
  useEffect(() => {
    run(usePlaybackStore.getState().currentFrame);
    return usePlaybackStore.subscribe((state, previous) => {
      if (state.currentFrame !== previous.currentFrame) run(state.currentFrame);
    });
    // `deps` re-syncs the DOM when the layout the callback measures has changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
