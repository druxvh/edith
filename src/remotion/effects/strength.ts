import { ease } from "../../lib/edl/animate";
import type { Effect } from "../../types/timeline";
import { hash } from "../fx/noise";

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** How strong an effect is on one frame of the block it is on. `length` is the block's, in frames. */
export function strengthAt(effect: Pick<Effect, "amount" | "pace" | "tempo" | "off">, at: number, length: number, fps: number, voice: (offset?: number) => number): number {
  if (effect.off) return 0;
  const { amount, pace = "steady", tempo = 1 } = effect;
  const seconds = at / fps;
  const into = () => ease("smooth", at / Math.max(1, tempo * fps));
  const away = () => ease("smooth", (length - 1 - at) / Math.max(1, tempo * fps));
  switch (pace) {
    case "steady":
      return amount;
    case "fade_in":
      return amount * into();
    case "fade_out":
      return amount * away();
    case "fade_both":
      return amount * Math.min(into(), away());
    case "pulse":
      return amount * (0.2 + 0.8 * Math.exp(-((seconds * tempo * 1.6) % 1) * 4.5));
    case "flicker":
      return amount * (hash(Math.floor(seconds * tempo * 10) + 3) > 0.42 ? 1 : 0.18);
    case "voice":
      return amount * clamp01((voice(0) * 3 + voice(-1) * 2 + voice(-2) * 2 + voice(-3)) / 6.5);
  }
}
