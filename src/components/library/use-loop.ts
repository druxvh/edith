import { useEffect, useRef, useState } from "react";

/**
 * Progress for a thumbnail that plays while pointed at. At rest it holds one telling frame, so
 * a grid of forty previews costs nothing until someone looks at one.
 */
export function useLoop(active: boolean, seconds: number, rest: number): number {
  const [progress, setProgress] = useState(rest);
  const raf = useRef(0);
  useEffect(() => {
    if (!active) return;
    const started = performance.now();
    const tick = (now: number) => {
      setProgress(((now - started) / 1000 / seconds) % 1);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf.current);
      setProgress(rest);
    };
  }, [active, seconds, rest]);
  return active ? progress : rest;
}
