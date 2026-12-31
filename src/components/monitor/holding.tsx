"use client";

import type { PlayerRef } from "@remotion/player";
import { Loader2 } from "lucide-react";
import { useEffect, useState, type RefObject } from "react";

/** Shorter waits are not worth a word. */
const NOTICED_MS = 450;

/** Says that the picture is held until something has come, such as the ground of a map. Goes next to the player, in the box it fills. */
export function Holding({ player }: { player: RefObject<PlayerRef | null> }) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const current = player.current;
    if (!current) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wait = () => { clearTimeout(timer); timer = setTimeout(() => setHeld(true), NOTICED_MS); };
    const go = () => { clearTimeout(timer); setHeld(false); };
    current.addEventListener("waiting", wait);
    current.addEventListener("resume", go);
    return () => { clearTimeout(timer); current.removeEventListener("waiting", wait); current.removeEventListener("resume", go); };
  }, [player]);
  return (
    <p role="status" className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
      {held ? <span className="flex items-center gap-2 rounded-full bg-black/80 px-3 py-1.5 text-xs text-white ring-1 ring-white/20"><Loader2 className="size-3.5 animate-spin" aria-hidden="true" />Loading</span> : null}
    </p>
  );
}
