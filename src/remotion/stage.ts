import type { Stage } from "../types/timeline";

/** Where the picture sits for a layout, in fractions of the frame, and what is done to it. */
export interface StagePose {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Corner radius in design pixels. */
  radius: number;
  dim: number;
  blur: number;
  zoom: number;
  shadow: number;
}

const FULL: StagePose = { x: 0, y: 0, w: 1, h: 1, radius: 0, dim: 0, blur: 0, zoom: 1, shadow: 0 };
const window_ = (x: number, y: number, w: number, h: number, radius = 34): StagePose => ({ ...FULL, x, y, w, h, radius, shadow: 1 });

/** Share of a tall or square frame the picture keeps while a card is on screen. */
export const SPLIT_PICTURE_SHARE = 0.48;

export function stagePose(stage: Stage | "split", width: number, height: number): StagePose {
  const portrait = height >= width;
  const ratio = height / width;
  switch (stage) {
    case "full":
      return FULL;
    case "dim":
      return { ...FULL, dim: 0.62 };
    case "blur":
      return { ...FULL, blur: 26, dim: 0.28, zoom: 1.06 };
    case "push":
      return { ...FULL, zoom: 1.18 };
    case "left":
      return portrait ? window_(0.045, 0.035, 0.91, 0.44) : window_(0.03, 0.055, 0.46, 0.89);
    case "right":
      return portrait ? window_(0.045, 0.525, 0.91, 0.44) : window_(0.51, 0.055, 0.46, 0.89);
    case "frame":
      return portrait ? window_(0.06, 0.2, 0.88, Math.min(0.6, 0.88 * (3 / 4) / ratio + 0.12)) : window_(0.11, 0.09, 0.78, 0.78);
    case "corner":
      return portrait ? window_(0.52, 0.04, 0.44, 0.44 / ratio, 26) : window_(0.695, 0.65, 0.275, 0.3, 26);
    case "circle": {
      const h = portrait ? 0.4 / ratio : 0.36;
      const w = h * ratio;
      return { ...window_(portrait ? 0.06 : 0.03, portrait ? 0.05 : 0.59, w, h), radius: 9999 };
    }
    case "split":
      return { ...FULL, h: SPLIT_PICTURE_SHARE };
  }
}

export function mixPose(from: StagePose, to: StagePose, t: number, width: number, height: number): StagePose {
  if (t >= 1) return to;
  const unit = Math.min(width, height) / 1080;
  // "Fully round" is only as large as the smaller side, or most of the move would show no rounding at all.
  const round = (pose: StagePose) => Math.min(pose.radius, (Math.min(pose.w * width, pose.h * height) / 2) / unit);
  const mix = (key: keyof StagePose) => from[key] + (to[key] - from[key]) * t;
  return { x: mix("x"), y: mix("y"), w: mix("w"), h: mix("h"), radius: round(from) + (round(to) - round(from)) * t, dim: mix("dim"), blur: mix("blur"), zoom: mix("zoom"), shadow: mix("shadow") };
}
