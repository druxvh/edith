import { useEffect, useState } from "react";
import { THUMB, useFilmstrip } from "@/components/timeline/use-filmstrip";
import { captionSettings } from "@/remotion/components/KineticCaptions";
import { luminance } from "@/lib/library/check";
import { getPreset } from "@/remotion/presets";
import type { TimelineProject } from "@/types/timeline";

/**
 * How light the picture is where the captions sit, measured on the small pictures the timeline
 * already shows. Rough, but it is the real footage and not a guess. Undefined until it is known.
 */
export function useCaptionLight(project: TimelineProject): ((sourceFrame: number) => number) | undefined {
  const strip = useFilmstrip(project.aRollSrc);
  const [levels, setLevels] = useState<{ url: string; band: string; values: number[] } | null>(null);
  const tall = project.height >= project.width;
  const at = captionSettings(getPreset(project.activePresetId), project.captionStyle).position ?? (tall ? 0.85 : 0.9);
  // A tall frame shows the middle of a wide clip.
  const [left, width] = tall ? [0.36, 0.28] : [0.14, 0.72];
  const band = `${at.toFixed(2)}:${tall}`;
  useEffect(() => {
    if (!strip) return;
    let gone = false;
    const picture = new Image();
    picture.onload = () => {
      if (gone) return;
      const canvas = document.createElement("canvas");
      [canvas.width, canvas.height] = [picture.naturalWidth, picture.naturalHeight];
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return;
      context.drawImage(picture, 0, 0);
      const scale = canvas.height / THUMB.height;
      const [tile, y, height] = [THUMB.width * scale, Math.max(0, Math.round((at - 0.06) * canvas.height)), Math.max(2, Math.round(canvas.height * 0.12))];
      const values = Array.from({ length: strip.count }, (_, i) => {
        const { data } = context.getImageData(Math.round((i + left) * tile), Math.min(y, canvas.height - height), Math.max(1, Math.round(tile * width)), height);
        // The lighter half counts: letters are lost where it is light, not on average.
        const lights = Array.from({ length: data.length / 4 }, (_, k) => luminance([data[k * 4], data[k * 4 + 1], data[k * 4 + 2], 1])).sort((a, b) => b - a);
        const half = lights.slice(0, Math.max(1, Math.floor(lights.length / 2)));
        return half.reduce((sum, v) => sum + v, 0) / half.length;
      });
      setLevels({ url: strip.url, band, values });
    };
    picture.src = strip.url;
    return () => {
      gone = true;
    };
  }, [strip, band, at, left, width]);
  if (!levels || levels.url !== strip?.url || levels.band !== band) return undefined;
  const { values } = levels;
  return (sourceFrame) => values[Math.min(values.length - 1, Math.max(0, Math.floor((sourceFrame / project.sourceDurationInFrames) * values.length)))];
}
