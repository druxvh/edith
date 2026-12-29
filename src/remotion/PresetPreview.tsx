import { AbsoluteFill, Img, interpolate, useCurrentFrame } from "remotion";
import type { CaptionBlock, OverlayBlock, PresetId } from "../types/timeline";
import { KineticCaptions } from "./components/KineticCaptions";
import { OverlayLayer } from "./components/OverlayLayer";
import "./fonts";
import { getPreset } from "./presets";
import { ThemeProvider } from "./theme";

export const PREVIEW = { width: 1600, height: 1000, fps: 30, durationInFrames: 210 } as const;
/** A frame where everything is settled, used when motion is reduced. */
export const PREVIEW_STILL_FRAME = 62;

/** Drawn large, because the whole frame is only a couple of centimetres wide where it is shown. */
const LARGE = { x: -190, y: -120, scale: 1.62, rotation: 0, opacity: 1 };
/** From the sample itself, so nothing is put into anyone's mouth. */
const OVERLAYS: OverlayBlock[] = [
  {
    id: "steps",
    layer: "preview",
    type: "progress_steps",
    startFrame: 4,
    durationInFrames: 98,
    placement: "right",
    transform: LARGE,
    props: { title: "The early web", steps: ["1993: images", "1994: cookies"], activeIndex: 1 },
  },
  {
    id: "stat",
    layer: "preview",
    type: "stat_counter",
    startFrame: 110,
    durationInFrames: 96,
    placement: "right",
    transform: LARGE,
    props: { value: 3, label: "Years that shaped it" },
  },
];

const phrase = (id: string, startFrame: number, text: string, step: number): CaptionBlock => {
  const words = text.split(" ");
  return {
    id,
    startFrame,
    durationInFrames: words.length * step + 10,
    words: words.map((word, i) => ({ text: word, from: i * step, to: (i + 1) * step })),
  };
};
const CAPTIONS = [
  phrase("one", 6, "Loved it, always had the sidebar", 14),
  phrase("two", 112, "because you could drag it.", 18),
];

/** The gallery card: the real components, playing a short loop over a still. */
export function PresetPreview({ presetId }: { presetId: PresetId }) {
  const frame = useCurrentFrame();
  // Scaling from the right edge slides the speaker left, clear of the card, without baring the frame.
  const scale = interpolate(frame, [0, PREVIEW.durationInFrames], [1.17, 1.22]);
  return (
    <ThemeProvider theme={getPreset(presetId)}>
      <AbsoluteFill style={{ overflow: "hidden" }}>
        <Img alt=""
          src="/sample/podcast-still.jpg"
          style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "12% 40%", transform: `scale(${scale})`, transformOrigin: "100% 40%" }}
        />
        <OverlayLayer overlays={OVERLAYS} />
        <KineticCaptions captions={CAPTIONS} override={{ scale: 1.7, maxWords: 3 }} />
      </AbsoluteFill>
    </ThemeProvider>
  );
}
