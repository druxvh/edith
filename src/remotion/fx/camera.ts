import { ease } from "../../lib/edl/animate";
import type { CameraMove } from "../../types/timeline";
import { jitter, wander } from "./noise";

export interface CameraPose {
  scale: number;
  /** Shift as a share of the frame. */
  x: number;
  y: number;
  rotation: number;
}
export const STILL: CameraPose = { scale: 1, x: 0, y: 0, rotation: 0 };

/** Camera moves over one clip. Each keeps enough zoom in hand that an edge never shows. */
export function cameraPose(kind: CameraMove, amount: number, frame: number, length: number, fps: number): CameraPose {
  if (kind === "none" || amount === 0) return STILL;
  const t = length > 1 ? Math.min(1, Math.max(0, frame / (length - 1))) : 0;
  const seconds = frame / fps;
  const pan = 0.02 + amount * 0.09;
  const room = 1 + pan * 2;
  switch (kind) {
    case "push_in":
      return { ...STILL, scale: 1 + t * (0.05 + amount * 0.35) };
    case "pull_out":
      return { ...STILL, scale: 1 + (1 - t) * (0.05 + amount * 0.35) };
    case "pan_left":
      return { ...STILL, scale: room, x: pan * (1 - 2 * t) };
    case "pan_right":
      return { ...STILL, scale: room, x: pan * (2 * t - 1) };
    case "tilt_up":
      return { ...STILL, scale: room, y: pan * (2 * t - 1) };
    case "tilt_down":
      return { ...STILL, scale: room, y: pan * (1 - 2 * t) };
    case "drift":
      return { scale: 1 + pan * 1.6 + t * amount * 0.06, x: pan * 0.7 * wander(seconds * 0.5), y: pan * 0.7 * wander(seconds * 0.45, 5), rotation: 0 };
    case "handheld": {
      const reach = 0.004 + amount * 0.018;
      return { scale: 1 + reach * 4 + amount * 0.02, x: reach * wander(seconds * 2.1), y: reach * wander(seconds * 1.8, 9), rotation: wander(seconds * 1.3, 3) * amount * 0.9 };
    }
    case "snap_zoom":
      return { ...STILL, scale: 1 + ease("snappy", frame / (fps * 0.35)) * (0.1 + amount * 0.5) };
    case "beat_pulse": {
      const beat = (seconds * 2) % 1;
      return { ...STILL, scale: 1 + Math.exp(-beat * 7) * (0.02 + amount * 0.14) };
    }
    case "impact_shake": {
      const force = Math.exp(-seconds * 5) * (0.01 + amount * 0.05);
      return { scale: 1 + force * 3, x: jitter(frame) * force, y: jitter(frame + 70) * force, rotation: jitter(frame + 140) * force * 40 };
    }
  }
}

/** Zoom that hides the corners a rotated picture would bare. */
export function coverScale(degrees: number, width: number, height: number): number {
  const a = Math.abs((degrees * Math.PI) / 180) % Math.PI;
  const angle = a > Math.PI / 2 ? Math.PI - a : a;
  if (angle < 0.0005) return 1;
  const ratio = Math.max(width / height, height / width);
  return Math.cos(angle) + Math.sin(angle) * ratio;
}
