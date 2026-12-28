import { useMemo } from "react";
import { Html5Audio, interpolate, Sequence } from "remotion";
import type { AudioBlock, CaptionBlock, Layer } from "../../types/timeline";

const DUCKED = 0.22;
/** Music gets out of the way quickly and comes back slowly, and does not jump up in every breath. */
const DIPS_OVER = 10;
const RETURNS_OVER = 32;
const BREATH = 54;

/** Which share of its level music has on each frame, from what is being said around it. */
function musicLevel(captions: CaptionBlock[]): (frame: number) => number {
  const talk: [from: number, to: number][] = [];
  for (const { startFrame, durationInFrames } of captions) {
    const last = talk.at(-1);
    if (last && startFrame - last[1] < BREATH) last[1] = Math.max(last[1], startFrame + durationInFrames);
    else talk.push([startFrame, startFrame + durationInFrames]);
  }
  return (frame) => {
    let share = 1;
    for (const [from, to] of talk) {
      if (from - frame > DIPS_OVER) break;
      if (frame >= from && frame < to) return DUCKED;
      share = Math.min(share, interpolate(frame, frame < from ? [from - DIPS_OVER, from] : [to, to + RETURNS_OVER], frame < from ? [1, DUCKED] : [DUCKED, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }));
    }
    return share;
  };
}

/** One stretch for each time a sound that repeats starts over, and a single one for any other. */
function rounds(block: AudioBlock): { from: number; length: number; trim: number }[] {
  if (!block.repeat || block.sourceDurationInFrames < 1) return [{ from: 0, length: block.durationInFrames, trim: block.sourceStartFrame }];
  const list: { from: number; length: number; trim: number }[] = [];
  for (let from = 0, trim = block.sourceStartFrame % block.sourceDurationInFrames; from < block.durationInFrames; trim = 0) {
    const length = Math.min(block.sourceDurationInFrames - trim, block.durationInFrames - from);
    list.push({ from, length, trim });
    from += length;
  }
  return list;
}

export function SoundTrack({ audio, captions, layers, voiceMuted }: { audio: AudioBlock[]; captions: CaptionBlock[]; layers: Layer[]; voiceMuted: boolean }) {
  const besideTalk = useMemo(() => musicLevel(captions), [captions]);
  const loudness = new Map(layers.map((layer) => [layer.id, layer.volume ?? 1]));
  return audio.flatMap((block) => {
    const volume = block.volume * (loudness.get(block.layer) ?? 1);
    return rounds(block).map(({ from, length, trim }, round) => (
    <Sequence key={round === 0 ? block.id : `${block.id}-${round}`} from={block.startFrame + from} durationInFrames={length} name={block.name} layout="none">
      <Html5Audio
        src={block.src}
        trimBefore={trim}
        useWebAudioApi={volume > 1}
        volume={(at) => {
          const f = at + from;
          const last = block.durationInFrames - 1;
          const fadeIn = block.fadeInFrames > 0 ? Math.min(1, f / block.fadeInFrames) : 1;
          const fadeOut = block.fadeOutFrames > 0 ? Math.min(1, (last - f) / block.fadeOutFrames) : 1;
          const duck = block.duck && !voiceMuted ? besideTalk(block.startFrame + f) : 1;
          return Math.max(0, volume * fadeIn * fadeOut * duck);
        }}
      />
    </Sequence>
    ));
  });
}
