import { Loader2 } from "lucide-react";
import { useMemo, useState, type SyntheticEvent } from "react";

export type Footage = "loading" | "ready" | "failed";

/**
 * Whether the recording is there, as told by the video in the player itself. The second part goes on the box around
 * the player: media events do not bubble, but they can be caught on the way down. The player also holds silent audio
 * tags and card images, so only the video of the talk counts.
 */
export function useFootage(src: string): [Footage, { onLoadedDataCapture: (event: SyntheticEvent) => void; onErrorCapture: (event: SyntheticEvent) => void }] {
  const [footage, setFootage] = useState<Footage>(src ? "loading" : "ready");
  const told = useMemo(() => ({
    onLoadedDataCapture: ({ target }: SyntheticEvent) => { if (target instanceof HTMLVideoElement) setFootage("ready"); },
    onErrorCapture: ({ target }: SyntheticEvent) => { if (target instanceof HTMLVideoElement && !target.closest("[data-hit]")) setFootage("failed"); },
  }), []);
  return [footage, told];
}

export function FootageNotice({ footage }: { footage: Footage }) {
  if (footage === "loading") return (
    <div role="status" className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2.5 bg-black/80 text-white">
      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
      Loading the clip
    </div>
  );
  if (footage === "failed") return (
    <p role="alert" className="pointer-events-none absolute inset-x-3 top-3 rounded-md bg-black/85 px-3 py-2 text-center text-xs text-pretty text-white ring-1 ring-white/20">
      The original clip could not be loaded, so only the graphics will play. Add it again from Home to make a new edit.
    </p>
  );
  return null;
}
