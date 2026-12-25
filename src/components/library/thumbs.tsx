"use client";

import { Thumbnail } from "@remotion/player";
import { useId, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { draggable, type LibraryItem } from "@/components/library/drag";
import { useLoop } from "@/components/library/use-loop";
import type { CaptionTemplate } from "@/lib/library/animations";
import type { GraphicTemplate } from "@/lib/library/graphics";
import type { TransitionTemplate } from "@/lib/library/transitions";
import { cn } from "@/lib/utils";
import { cameraPose } from "@/remotion/fx/camera";
import { gradeLook } from "@/remotion/fx/grade";
import { ChannelSplit } from "@/remotion/fx/LibraryTransition";
import { edgeFor, loopLook, MOTION_DEFAULTS, motionLook } from "@/remotion/fx/motion";
import { DEFAULT_INTENSITY, defaultColor, defaultDirection, transitionLook } from "@/remotion/fx/transitions";
import { LibraryPreview, PREVIEW_FPS } from "@/remotion/LibraryPreview";
import { getPreset } from "@/remotion/presets";
import { NEUTRAL_GRADE } from "@/lib/edl/edit";
import type { CameraMove, Look, LoopKind, MotionKind, PresetId } from "@/types/timeline";

const STILL_A = "/sample/thumb-a.jpg";
const STILL_B = "/sample/thumb-b.jpg";
const WIDTH = 160;
const HEIGHT = 90;

/** The frame around every library item: click to use it, or drag it to the timeline. */
export function Tile({ name, item, active, onUse, children, wide }: { name: string; item?: LibraryItem; active?: boolean; onUse: () => void; children: (playing: boolean) => ReactNode; wide?: boolean }) {
  const [playing, setPlaying] = useState(false);
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onUse}
      onPointerEnter={(event) => event.pointerType === "mouse" && setPlaying(true)}
      onPointerLeave={() => setPlaying(false)}
      onFocus={(event) => event.target.matches(":focus-visible") && setPlaying(true)}
      onBlur={() => setPlaying(false)}
      {...(item && draggable(item))}
      className="group/tile min-w-0 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span
        className={cn(
          "relative block w-full overflow-hidden rounded-md bg-black ring-1 ring-white/10 group-hover/tile:ring-white/45",
          wide ? "aspect-[16/7]" : "aspect-video",
          active && "ring-2 ring-value group-hover/tile:ring-value",
        )}
      >
        {children(playing)}
      </span>
      <span className={cn("mt-1 mb-0.5 block truncate px-0.5 text-xs", active ? "text-white" : "text-muted-foreground group-hover/tile:text-foreground")}>{name}</span>
    </button>
  );
}

const Still = ({ src, style }: { src: string; style?: CSSProperties }) => (
  // Plain images: these are tiny static files scaled by the effect being shown.
  // eslint-disable-next-line @next/next/no-img-element
  <img src={src} alt="" draggable={false} className="absolute inset-0 size-full object-cover" style={style} />
);

export function TransitionThumb({ template, presetId, playing }: { template: TransitionTemplate; presetId: PresetId; playing: boolean }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  // Transitions that hide the cut are blank half way, so those rest a little earlier.
  const covers = ["dip", "flash", "shutter", "color_panels"].includes(template.kind);
  const loop = useLoop(playing, 1.5, covers ? 0.27 : 0.45);
  // Holds each still for a moment on either side, so the change itself is easy to read.
  const p = playing ? Math.min(1, Math.max(0, (loop - 0.18) / 0.6)) : loop;
  const { palette } = getPreset(presetId);
  const { kind } = template;
  const look = transitionLook(kind, p, {
    direction: template.direction ?? defaultDirection(kind),
    ease: template.ease ?? "smooth",
    intensity: template.intensity ?? DEFAULT_INTENSITY,
    color: template.color ?? defaultColor(kind),
    accents: [palette.accent, palette.text, palette.background],
    width: WIDTH,
    height: HEIGHT,
  });
  const split = look.split && Math.abs(look.split) > 0.2 ? look.split : 0;
  const scene = (src: string, style: CSSProperties) => (
    <span className="absolute inset-0" style={{ ...style, filter: [style.filter, split ? `url(#${id})` : ""].filter(Boolean).join(" ") || undefined }}>
      <Still src={src} />
    </span>
  );
  return (
    <span className="absolute inset-0 isolate overflow-hidden">
      {split ? <ChannelSplit id={id} offset={split} /> : null}
      {scene(STILL_A, look.outgoing)}
      {scene(STILL_B, look.incoming)}
      {look.overlays.map((overlay, i) => <span key={i} style={{ ...overlay, zIndex: 2 }} />)}
    </span>
  );
}

/** Crops to where each family of graphics sits, because a whole frame would be unreadable this small. */
function cropFor({ block, category }: GraphicTemplate): CSSProperties {
  const side = "placement" in block && block.placement === "left" ? "2%" : "98%";
  if (category === "Lower thirds") return { transform: "scale(2)", transformOrigin: `${block.placement === "center" ? "50%" : "3%"} 84%` };
  if (category === "Data" || category === "Lists" || block.type === "message") return { transform: "scale(2)", transformOrigin: `${side} 38%` };
  if (block.type === "title_card" && block.props.design === "minimal") return { transform: "scale(2.6)", transformOrigin: "3% 5%" };
  if (block.type === "title_card" && block.props.design === "stack") return { transform: "scale(1.5)", transformOrigin: "4% 82%" };
  if ((block.type === "text" || block.type === "title_card") && block.transform?.y) return { transform: "scale(1.6)", transformOrigin: "50% 88%" };
  if (block.type === "social" || block.type === "typewriter" || (block.type === "callout" && !block.transform?.x)) return { transform: "scale(1.7)", transformOrigin: "50% 92%" };
  if (block.type === "callout" || (block.type === "annotation" && block.transform?.x)) return { transform: "scale(1.9)", transformOrigin: "92% 42%" };
  if (block.type === "countdown") return { transform: "scale(1.7)", transformOrigin: "100% 50%" };
  if (block.type === "media" && block.props.fit !== "full") return { transform: "scale(1.5)", transformOrigin: block.transform ? "100% 0%" : `${side} 45%` };
  return {};
}

export function GraphicThumb({ template, presetId, playing }: { template: GraphicTemplate; presetId: PresetId; playing: boolean }) {
  const length = Math.round(template.seconds * PREVIEW_FPS);
  const progress = useLoop(playing, template.seconds, 0.62);
  const inputProps = useMemo(() => ({ presetId, block: template.block, length }), [presetId, template, length]);
  return (
    <span className="absolute inset-0" style={cropFor(template)}>
      <Thumbnail
        component={LibraryPreview}
        inputProps={inputProps}
        compositionWidth={1920}
        compositionHeight={1080}
        durationInFrames={length}
        fps={PREVIEW_FPS}
        frameToDisplay={Math.min(length - 1, Math.floor(progress * length))}
        style={{ width: "100%", height: "100%" }}
      />
    </span>
  );
}

const CAPTION_WORDS = "Make every word count".split(" ").map((text, i) => ({ text, from: i * 12, to: i * 12 + 11 }));

export function CaptionThumb({ template, presetId, playing }: { template: CaptionTemplate; presetId: PresetId; playing: boolean }) {
  const length = 54;
  const progress = useLoop(playing, 1.8, 0.5);
  const inputProps = useMemo(
    () => ({ presetId, length, captionStyle: { ...template.style, position: 0.5 }, captions: [{ id: "c", startFrame: 0, durationInFrames: length, words: CAPTION_WORDS }] }),
    [presetId, template],
  );
  return (
    <span className="absolute inset-0" style={{ transform: `scale(${template.style?.scale || template.style?.mode === "word" ? 1.7 : 2.7})` }}>
      <Thumbnail component={LibraryPreview} inputProps={inputProps} compositionWidth={1920} compositionHeight={1080} durationInFrames={length} fps={PREVIEW_FPS} frameToDisplay={Math.floor(progress * (length - 1))} style={{ width: "100%", height: "100%" }} />
    </span>
  );
}

const Sample = ({ presetId, style, inner }: { presetId: PresetId; style: CSSProperties; inner?: CSSProperties }) => {
  const { palette, fonts, card } = getPreset(presetId);
  return (
    <span className="absolute inset-0 flex items-center justify-center bg-[#26282c]">
      <span style={style}>
        <span
          className="flex h-10 w-16 items-center justify-center text-lg"
          style={{ background: palette.accent, color: palette.onAccent, fontFamily: fonts.heading, fontWeight: fonts.headingWeight, borderRadius: Math.min(card.radius / 4, 12), ...inner }}
        >
          Aa
        </span>
      </span>
    </span>
  );
};

export function MotionThumb({ kind, edge, presetId, playing }: { kind: MotionKind; edge: "in" | "out"; presetId: PresetId; playing: boolean }) {
  const loop = useLoop(playing, MOTION_DEFAULTS[kind].seconds + 0.9, 0.4);
  const share = MOTION_DEFAULTS[kind].seconds / (MOTION_DEFAULTS[kind].seconds + 0.9);
  const t = playing ? Math.min(1, loop / share) : 0.4;
  return <Sample presetId={presetId} style={motionLook(kind, edge === "in" ? t : 1 - t, edgeFor(kind, 30).ease, 0.32)} />;
}

export function LoopThumb({ kind, presetId, playing }: { kind: LoopKind; presetId: PresetId; playing: boolean }) {
  const loop = useLoop(playing, 4, 0.18);
  return <Sample presetId={presetId} style={loopLook(kind, loop * 120, 30, 0.8, 0.5)} />;
}

export function LookThumb({ look }: { look: Look }) {
  const { filter, layers } = gradeLook({ ...NEUTRAL_GRADE, look }, 0, 0.18);
  return (
    <span className="absolute inset-0 isolate">
      <Still src={STILL_A} style={{ filter }} />
      {layers.map((layer, i) => <span key={i} className="absolute inset-0" style={layer} />)}
    </span>
  );
}

export function MoveThumb({ kind, playing }: { kind: CameraMove; playing: boolean }) {
  const length = 60;
  const loop = useLoop(playing, 2, 0.5);
  const pose = cameraPose(kind, 0.7, loop * length, length, 30);
  return <Still src={STILL_A} style={{ transform: `translate(${pose.x * 100}%, ${pose.y * 100}%) scale(${pose.scale}) rotate(${pose.rotation}deg)` }} />;
}
