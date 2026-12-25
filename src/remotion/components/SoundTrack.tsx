import { useMemo } from "react";
import { Html5Audio, interpolate, Sequence } from "remotion";
import type { AudioBlock, CaptionBlock, Layer } from "../../types/timeline";

const DUCKED = 0.22;
const DUCK_RAMP = 8;

/** How far each frame is from someone speaking, so music can dip and come back smoothly. */
function speechDistance(captions: CaptionBlock[]): (frame: number) => number {
  const spans = captions.map((c) => [c.startFrame, c.startFrame + c.durationInFrames] as const);
  return (frame) => {
    let nearest = Infinity;
    for (const [from, to] of spans) {
      if (frame >= from && frame < to) return 0;
      nearest = Math.min(nearest, frame < from ? from - frame : frame - to + 1);
      if (from > frame + DUCK_RAMP * 2) break;
    }
    return nearest;
  };
}

export function SoundTrack({ audio, captions, layers, voiceMuted }: { audio: AudioBlock[]; captions: CaptionBlock[]; layers: Layer[]; voiceMuted: boolean }) {
  const distance = useMemo(() => speechDistance(captions), [captions]);
  const loudness = new Map(layers.map((layer) => [layer.id, layer.volume ?? 1]));
  return audio.map((block) => {
    const volume = block.volume * (loudness.get(block.layer) ?? 1);
    return (
    <Sequence key={block.id} from={block.startFrame} durationInFrames={block.durationInFrames} name={block.name} layout="none">
      <Html5Audio
        src={block.src}
        trimBefore={block.sourceStartFrame}
        useWebAudioApi={volume > 1}
        volume={(f) => {
          const last = block.durationInFrames - 1;
          const fadeIn = block.fadeInFrames > 0 ? Math.min(1, f / block.fadeInFrames) : 1;
          const fadeOut = block.fadeOutFrames > 0 ? Math.min(1, (last - f) / block.fadeOutFrames) : 1;
          const duck =
            block.duck && !voiceMuted
              ? interpolate(distance(block.startFrame + f), [0, DUCK_RAMP], [DUCKED, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
              : 1;
          return Math.max(0, volume * fadeIn * fadeOut * duck);
        }}
      />
    </Sequence>
    );
  });
}
