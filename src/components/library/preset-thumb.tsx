"use client";

import { Thumbnail } from "@remotion/player";
import { useMemo } from "react";
import { useLoop } from "@/components/library/use-loop";
import { PresetPreview, PREVIEW, PREVIEW_STILL_FRAME } from "@/remotion/PresetPreview";
import type { PresetId } from "@/types/timeline";

/** A look, shown on a speaker with its own type, card and captions. Plays while pointed at. */
export function PresetThumb({ presetId, playing }: { presetId: PresetId; playing: boolean }) {
  const { width, height, fps, durationInFrames } = PREVIEW;
  const progress = useLoop(playing, durationInFrames / fps, PREVIEW_STILL_FRAME / durationInFrames);
  const inputProps = useMemo(() => ({ presetId }), [presetId]);
  return (
    <span className="absolute inset-0">
      <Thumbnail component={PresetPreview} inputProps={inputProps} compositionWidth={width} compositionHeight={height} durationInFrames={durationInFrames} fps={fps} frameToDisplay={Math.floor(progress * durationInFrames)} style={{ width: "100%" }} />
    </span>
  );
}
