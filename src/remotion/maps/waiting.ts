import { useContext, useLayoutEffect } from "react";
import { Internals, useBufferState, useRemotionEnvironment } from "remotion";

/** Seconds before its time that a map or a 360° photo is put on the page, to get everything it needs while nobody sees it. */
export const AHEAD_SECONDS = 20;
/** Longest time that playing waits for one. After that it goes on with what is there. */
const HOLD_MS = 8000;

/** Whether this is on the page ahead of its time, where nobody sees it yet. */
export const useEarly = (): boolean => useContext(Internals.SequenceContext)?.premounting === true;

/** Keeps the player waiting for something that is not ready, but only once it is really on screen. */
export function useWaitFor(unready: boolean): void {
  const early = useEarly();
  const { isRendering } = useRemotionEnvironment();
  const { delayPlayback } = useBufferState();
  const waits = unready && !early && !isRendering;
  useLayoutEffect(() => {
    if (!waits) return;
    let held: { unblock: () => void } | null = null;
    // Where there is no player, as in the studio of a 360° photo, there is nobody to keep waiting.
    try { held = delayPlayback(); } catch { return; }
    const enough = setTimeout(() => held?.unblock(), HOLD_MS);
    return () => { clearTimeout(enough); held?.unblock(); };
  }, [waits, delayPlayback]);
}
