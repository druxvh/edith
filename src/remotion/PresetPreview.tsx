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

const OVERLAYS: OverlayBlock[] = [
  {
    id: "chart",
    layer: "preview",
    type: "bar_chart",
    startFrame: 4,
    durationInFrames: 98,
    placement: "right",
    props: {
      title: "Week-one retention",
      suffix: "%",
      items: [
        { label: "Jan", value: 32 },
        { label: "Feb", value: 41 },
        { label: "Mar", value: 55 },
        { label: "Apr", value: 71 },
      ],
    },
  },
  {
    id: "stat",
    layer: "preview",
    type: "stat_counter",
    startFrame: 110,
    durationInFrames: 96,
    placement: "right",
    props: { value: 2.4, prefix: "$", suffix: "M", label: "New annual revenue", sublabel: "Four months, no new features" },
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
  phrase("one", 6, "Retention more than doubled by April.", 14),
  phrase("two", 112, "And it showed up in revenue.", 14),
];

/** The gallery card: the real components, playing a short loop over a still. */
export function PresetPreview({ presetId }: { presetId: PresetId }) {
  const frame = useCurrentFrame();
  // Scaling from the right edge slides the speaker left, clear of the card, without baring the frame.
  const scale = interpolate(frame, [0, PREVIEW.durationInFrames], [1.17, 1.22]);
  return (
    <ThemeProvider theme={getPreset(presetId)}>
      <AbsoluteFill style={{ overflow: "hidden" }}>
        <Img
          src="/sample/poster.jpg"
          style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "52% 40%", transform: `scale(${scale})`, transformOrigin: "100% 40%" }}
        />
        <OverlayLayer overlays={OVERLAYS} />
        <KineticCaptions captions={CAPTIONS} />
      </AbsoluteFill>
    </ThemeProvider>
  );
}
