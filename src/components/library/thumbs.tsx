"use client";

import { Thumbnail } from "@remotion/player";
import { useId, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { draggable, type LibraryItem } from "@/components/library/drag";
import { useLoop } from "@/components/library/use-loop";
import { useElementSize } from "@/hooks/use-element-size";
import type { CaptionTemplate } from "@/lib/library/animations";
import type { EffectTemplate } from "@/lib/library/effects";
import type { GraphicTemplate } from "@/lib/library/graphics";
import { DRAWN_BY_CARD } from "@/lib/library/pictures";
import type { TransitionTemplate } from "@/lib/library/transitions";
import { cn } from "@/lib/utils";
import { cameraPose } from "@/remotion/fx/camera";
import { gradeLook } from "@/remotion/fx/grade";
import { TransitionScene } from "@/remotion/fx/LibraryTransition";
import { edgeFor, loopLook, MOTION_DEFAULTS, motionLook } from "@/remotion/fx/motion";
import { transitionLook, transitionParams } from "@/remotion/fx/transitions";
import { graphicDef } from "@/remotion/graphics";
import { LibraryPreview, PREVIEW_FPS } from "@/remotion/LibraryPreview";
import { getPreset } from "@/remotion/presets";
import { DEFAULT_PROPS, NEUTRAL_GRADE, seedEffect } from "@/lib/edl/edit";
import { areaStyle, drawEffects, EffectDefs, effectStyle } from "@/remotion/effects/stack";
import { stagePose } from "@/remotion/stage";
import type { CameraMove, CaptionMode, CaptionOverride, Grade, Look, LoopKind, MotionKind, PresetId, Stage } from "@/types/timeline";

const STILL_A = "/sample/podcast-wide.jpg";
const STILL_B = "/sample/podcast-close.jpg";
const WIDTH = 160;
const HEIGHT = 90;

/** The frame around every library item: click to use it, or drag it to the timeline. */
export function Tile({ name, item, active, onUse, children, wide, hint }: { name: string; item?: LibraryItem; active?: boolean; onUse: () => void; children: (playing: boolean) => ReactNode; wide?: boolean; hint?: string }) {
  const [playing, setPlaying] = useState(false);
  return (
    <button
      type="button"
      aria-pressed={active}
      title={hint ?? (item ? `${name}. Click to use it, or drag it where you want it` : name)}
      onClick={onUse}
      onPointerEnter={(event) => event.pointerType === "mouse" && setPlaying(true)}
      onPointerLeave={() => setPlaying(false)}
      onFocus={(event) => event.target.matches(":focus-visible") && setPlaying(true)}
      onBlur={() => setPlaying(false)}
      {...(item && draggable(item))}
      className="group/tile min-w-0 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span
        aria-hidden="true"
        className={cn(
          "relative block w-full overflow-hidden rounded-lg bg-black ring-1 ring-white/10 group-hover/tile:ring-white/55",
          wide ? "aspect-[16/7]" : "aspect-video",
          active && "ring-2 ring-white group-hover/tile:ring-white",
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
  // Transitions that hide the cut are blank half way, so those rest a little earlier.
  const covers = ["dip", "flash", "shutter", "color_panels", "tv_off", "lens", "crash_zoom", "stretch", "spotlight", "curve", "stairs", "shockwave", "equalizer", "newspaper", "shatter", "speed_lines"].includes(template.kind);
  const late = ["glass_orb", "depth_push", "parallax", "card_swap", "light_edge"].includes(template.kind);
  const loop = useLoop(playing, 1.6, covers ? 0.3 : late ? 0.55 : 0.46);
  // Holds each still for a moment on either side, so the change itself is easy to read.
  const p = playing ? Math.min(1, Math.max(0, (loop - 0.18) / 0.62)) : loop;
  const { palette } = getPreset(presetId);
  const { kind } = template;
  const [measure, size] = useElementSize<HTMLSpanElement>();
  const look = transitionLook(kind, p, transitionParams(kind, template, palette, { width: WIDTH, height: HEIGHT }));
  return (
    <span ref={measure} className="absolute inset-0">
      {/* Drawn at one size and scaled to the tile, because strips and tiles are placed in pixels. */}
      <span className="absolute top-0 left-0 isolate origin-top-left overflow-hidden" style={{ width: WIDTH, height: HEIGHT, transform: `scale(${(size?.width ?? WIDTH) / WIDTH})` }}>
        <TransitionScene look={look} entering={false} aspect={WIDTH / HEIGHT}><Still src={STILL_A} /></TransitionScene>
        <TransitionScene look={look} entering aspect={WIDTH / HEIGHT}><Still src={STILL_B} /></TransitionScene>
      </span>
    </span>
  );
}

/** Close enough to see a halftone dot in a tile the size of a stamp. */
const EFFECT_UNIT = HEIGHT / 480;
const EFFECT_SECONDS = 3;

/** An effect on the sample picture, drawn by the same code as the finished video. */
export function EffectThumb({ template, presetId, playing }: { template: EffectTemplate; presetId: PresetId; playing: boolean }) {
  const loop = useLoop(playing, EFFECT_SECONDS, 0.4);
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [measure, size] = useElementSize<HTMLSpanElement>();
  const { palette, fonts } = getPreset(presetId);
  const effects = useMemo(() => template.seeds.map((seed, i) => seedEffect(seed, String(i))), [template]);
  const graphic = !template.on.includes("picture") && template.on.includes("graphic");
  const length = EFFECT_SECONDS * 30;
  const at = loop * length;
  const voice = (offset = 0) => 0.5 + 0.5 * Math.sin((at + offset) / 5) * Math.sin((at + offset) / 13);
  const shape = template.area ? { ...DEFAULT_PROPS.adjustment, ...template.area } : null;
  const drawn = drawEffects(effects, { on: graphic ? "graphic" : shape ? "area" : "picture", at, length, fps: 30, unit: graphic ? 0.3 : EFFECT_UNIT, width: WIDTH, height: HEIGHT, screen: 1, voice, palette }, id);
  if (graphic) {
    return (
      <span className="absolute inset-0 flex items-center justify-center bg-[#26282c]">
        <EffectDefs defs={drawn?.defs ?? []} spill />
        <span className="text-[1.7rem] leading-none" style={{ fontFamily: fonts.heading, fontWeight: fonts.headingWeight, color: "#f6f6f7", ...effectStyle(drawn) }}>Aa</span>
      </span>
    );
  }
  const filter = drawn?.filter.trim();
  // A little smaller than in the video, so that the shape can be told from the picture.
  const place = shape ? areaStyle(shape, { x: 0, y: 0, w: shape.width * 0.1, h: shape.height * 0.1, rotation: 0 }, WIDTH, HEIGHT, 0.1) : null;
  return (
    <span ref={measure} className="absolute inset-0">
    {/* Drawn at one size and scaled to the tile, because these effects are measured in pixels. */}
    <span className="absolute top-0 left-0 isolate origin-top-left overflow-hidden bg-black" style={{ width: WIDTH, height: HEIGHT, transform: `scale(${(size?.width ?? WIDTH) / WIDTH})` }}>
      <EffectDefs defs={drawn?.defs ?? []} />
      {place ? (
        <>
          <Still src={STILL_B} />
          {filter ? <span style={{ ...place, backdropFilter: filter, WebkitBackdropFilter: filter }} /> : null}
          {[...(drawn?.under ?? []), ...(drawn?.over ?? [])].map((style, i) => <span key={i} className="overflow-hidden" style={place}><span className="absolute inset-0" style={style} /></span>)}
        </>
      ) : (
        <>
          <span className="absolute inset-0" style={{ ...(drawn?.clip && { clipPath: drawn.clip }), ...drawn?.mask }}>
            <span className="absolute inset-0" style={drawn?.outer}>
              <span className="absolute inset-0" style={{ ...drawn?.inner, ...(filter && { filter }), ...(drawn?.transform && { transform: drawn.transform.trim() }), ...(drawn?.innerClip && { clipPath: drawn.innerClip }) }}><Still src={STILL_B} /></span>
            </span>
            {drawn?.under.map((style, i) => <span key={i} className="absolute inset-0" style={style} />)}
          </span>
          {drawn?.over.map((style, i) => <span key={i} className="absolute inset-0" style={style} />)}
        </>
      )}
    </span>
    </span>
  );
}

/** Crops to where each family of graphics sits, because a whole frame would be unreadable this small. */
function cropFor({ block, category }: Pick<GraphicTemplate, "block"> & { category: string }): CSSProperties {
  if (block.type === "motion") {
    const def = graphicDef(block.props.kind);
    if (!def || def.layout === "fill") return {};
    if (def.layout === "card") return { transform: "scale(1.7)", transformOrigin: "99% 40%" };
    const { x = 0, y = 0 } = block.transform ?? {};
    if (x === 0 && y === 0) return { transform: "scale(1.14)" };
    // Small ones are shown up close, where they sit.
    return { transform: `scale(${x === 0 && Math.abs(y) < 300 ? 1.22 : 1.6})`, transformOrigin: `${50 + (x / 1920) * 145}% ${50 + (y / 1080) * 150}%` };
  }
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

/** Where a still tile rests, for graphics that show best at another moment. */
const RESTS: Record<string, number> = { burst: 0.2, light_sweep: 0.62, lens_flare: 0.42, ai_prompt: 0.84, flap_board: 0.72, bar_race: 0.5, fading_lines: 0.5, designer_cursor: 0.42 };

/** Moments of a map or a 360° view that were drawn beforehand, by scripts/posters.mjs. */
const POSTER_MOMENTS = 12;
function PosterThumb({ id, seconds, playing }: { id: string; seconds: number; playing: boolean }) {
  const progress = useLoop(playing, seconds, 0.7);
  const moment = Math.min(POSTER_MOMENTS - 1, Math.floor(progress * POSTER_MOMENTS));
  return <span className="absolute inset-0" style={{ backgroundImage: `url(/library/${id}.jpg)`, backgroundSize: `${POSTER_MOMENTS * 100}% 100%`, backgroundPosition: `${(moment / (POSTER_MOMENTS - 1)) * 100}% 0` }} />;
}

export function GraphicThumb(props: { template: Omit<GraphicTemplate, "category"> & { category: string }; presetId: PresetId; playing: boolean }) {
  const { template, playing } = props;
  if (template.block.type === "motion" && DRAWN_BY_CARD.has(template.block.props.kind)) return <PosterThumb id={template.id} seconds={template.seconds} playing={playing} />;
  return <DrawnThumb {...props} />;
}

function DrawnThumb({ template, presetId, playing }: { template: Omit<GraphicTemplate, "category"> & { category: string }; presetId: PresetId; playing: boolean }) {
  const length = Math.round(template.seconds * PREVIEW_FPS);
  const progress = useLoop(playing, template.seconds, (template.block.type === "motion" && RESTS[template.block.props.kind]) || 0.62);
  const inputProps = useMemo(() => ({ presetId, block: template.block, length, still: STILL_A }), [presetId, template, length]);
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

/** How much each style is enlarged for its tile. Wide and tall ones less, so that all of the words fit. */
const CAPTION_SCALE: Partial<Record<CaptionMode, number>> = { karaoke: 2, gradient: 2.1, bounce: 1.5, scatter: 1.9, stack: 1.35, word: 1.7, blur_in: 2.2, glass: 2.3, serif_mix: 1.9, spotlight: 2.1, roll: 1.9, chips: 2, magnet: 1.6, block: 1.45, pop: 2.4 };
/** Styles that bring words in one by one rest near the end, when they are all there. */
const ONE_BY_ONE = new Set<CaptionMode | undefined>(["bounce", "scatter", "stack", "typed", "blur_in", "serif_mix", "roll", "chips", "block"]);

export function CaptionThumb({ template, presetId, playing }: { template: CaptionTemplate; presetId: PresetId; playing: boolean }) {
  const length = 54;
  const mode = template.style?.mode;
  const progress = useLoop(playing, 1.8, ONE_BY_ONE.has(mode) ? 0.86 : 0.5);
  const inputProps = useMemo(
    () => ({ presetId, length, captionStyle: { ...template.style, position: 0.5, offset: 0 }, captions: [{ id: "c", startFrame: 0, durationInFrames: length, words: CAPTION_WORDS.map((w, i) => ({ ...w, strong: template.style?.emphasis && i === 1 ? true : undefined })) }] }),
    [presetId, template],
  );
  return (
    <span className="absolute inset-0" style={{ transform: `scale(${Math.min(2.9, ((mode && CAPTION_SCALE[mode]) ?? 2.7) / (template.style?.scale ?? 1)).toFixed(2)})` }}>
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
  return <Sample presetId={presetId} style={loopLook(kind, loop * 120, 30, 0.8, 0.5, { voice: (offset = 0) => Math.max(0, Math.sin((loop * 120 + offset) / 5) * Math.sin((loop * 120 + offset) / 13)) })} />;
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

/** The speaker in each layout, on the look's own ground. */
export function StageThumb({ stage, presetId }: { stage: Stage; presetId: PresetId }) {
  const pose = stagePose(stage, 1920, 1080);
  const { palette } = getPreset(presetId);
  return (
    <span className="absolute inset-0" style={{ background: `radial-gradient(ellipse at 50% 20%, color-mix(in srgb, ${palette.accent} 26%, ${palette.background}), ${palette.background} 75%)` }}>
      <span className="absolute overflow-hidden" style={{ left: `${pose.x * 100}%`, top: `${pose.y * 100}%`, width: `${pose.w * 100}%`, height: `${pose.h * 100}%`, borderRadius: pose.radius > 1000 ? "50%" : pose.radius / 9 }}>
        <Still src={STILL_A} style={{ transform: `scale(${pose.zoom})`, filter: pose.blur ? "blur(2.5px)" : undefined }} />
        {pose.dim ? <span className="absolute inset-0 bg-black" style={{ opacity: pose.dim }} /> : null}
      </span>
    </span>
  );
}

const RECIPE_WORDS = "It’s still stateless".split(" ").map((text, i) => ({ text, from: i * 14, to: i * 14 + 13 }));

/** A recipe's own captions and colour over the sample frame. */
export function RecipeThumb({ presetId, style, grade, playing }: { presetId: PresetId; style?: CaptionOverride; grade?: Grade; playing: boolean }) {
  const length = 54;
  const progress = useLoop(playing, 1.9, 0.6);
  const inputProps = useMemo(() => ({ presetId, length, still: STILL_B, grade, captionStyle: { ...style, position: 0.72, scale: (style?.scale ?? 1) * 1.6 }, captions: [{ id: "r", startFrame: 0, durationInFrames: length, words: RECIPE_WORDS }] }), [presetId, style, grade]);
  return <Thumbnail component={LibraryPreview} inputProps={inputProps} compositionWidth={1920} compositionHeight={1080} durationInFrames={length} fps={PREVIEW_FPS} frameToDisplay={Math.floor(progress * (length - 1))} style={{ width: "100%", height: "100%" }} />;
}
