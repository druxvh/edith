import { ASPECTS, type AspectRatio } from "../lib/edl/edit";
import { defaultLayers, DIRECTOR_LAYER } from "../lib/edl/layers";
import { FPS } from "../lib/edl/time";
import type { CaptionBlock, OverlayBlock, PresetId, TimelineProject } from "../types/timeline";

const phrase = (id: string, startFrame: number, text: string, step = 13): CaptionBlock => {
  const words = text.split(" ");
  return { id, startFrame, durationInFrames: words.length * step + 8, words: words.map((word, i) => ({ text: word, from: i * step, to: (i + 1) * step })) };
};

const OVERLAYS: OverlayBlock[] = [
  { id: "p1", layer: DIRECTOR_LAYER, type: "lower_third", startFrame: 12, durationInFrames: 96, placement: "left", props: { heading: "Your name", subheading: "What you do" } },
  { id: "p2", layer: DIRECTOR_LAYER, type: "bar_chart", startFrame: 132, durationInFrames: 120, placement: "right", props: { title: "Numbers you mention", suffix: "%", items: [{ label: "Jan", value: 32 }, { label: "Feb", value: 41 }, { label: "Mar", value: 55 }, { label: "Apr", value: 71 }] } },
  { id: "p3", layer: DIRECTOR_LAYER, type: "kinetic_quote", startFrame: 276, durationInFrames: 84, placement: "center", props: { quote: "The line worth remembering", accentWord: "remembering" } },
];

/**
 * A twelve-second stand-in edit over someone's own clip, so they can judge a look on their
 * footage before anything is uploaded or transcribed.
 */
export function previewProject(src: string, seconds: number, activePresetId: PresetId, aspect: AspectRatio): TimelineProject {
  const source = Math.max(60, Math.floor(seconds * FPS));
  const length = Math.min(372, source);
  const half = Math.floor(length / 3);
  // Taken from different parts of the clip, with spare footage around the cut for a transition.
  const second = Math.min(source - (length - half), Math.max(half + 40, Math.floor(source * 0.4)));
  const segment = (id: string, startFrame: number, durationInFrames: number, sourceStartFrame: number, zoom: number) => ({ id, startFrame, durationInFrames, sourceStartFrame, zoom, focusX: 0.5, focusY: 0.4 });
  return {
    id: "preview",
    title: "Preview",
    fps: FPS,
    ...ASPECTS[aspect],
    durationInFrames: length,
    activePresetId,
    aRollSrc: src,
    sourceDurationInFrames: source,
    aRollSegments: [segment("a", 0, half, Math.min(20, Math.max(0, source - length)), 1), segment("b", half, length - half, Math.max(half + 20, second), 1.06)].map((s) => ({ ...s, sourceStartFrame: Math.min(s.sourceStartFrame, source - s.durationInFrames) })),
    overlays: OVERLAYS.filter((o) => o.startFrame + o.durationInFrames <= length),
    transitions: [{ id: "t", toSegmentId: "b", durationInFrames: 22, kind: "preset" }],
    captions: [phrase("c1", 6, "Your own words appear here,"), phrase("c2", 92, "timed to the moment you say them"), phrase("c3", 190, "with charts where the numbers are.")].filter((c) => c.startFrame + c.durationInFrames <= length),
    layers: defaultLayers(),
  };
}
