export const FPS = 30;

export const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max));

export const secondsToFrames = (seconds: number, fps: number) => Math.round(seconds * fps);

/** `1:07:14` style readout: minutes, seconds, frames. */
export function formatTimecode(frame: number, fps: number): string {
  const safe = Math.max(0, Math.floor(frame));
  const totalSeconds = Math.floor(safe / fps);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(minutes)}:${pad(seconds)}:${pad(safe % fps)}`;
}

/** `1:07` style label for rulers and summaries. */
export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
