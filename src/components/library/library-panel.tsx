"use client";

import { BadgeCheck, Captions, ChefHat, Clapperboard, Compass, LayoutTemplate, MapPinned, Rotate3d, Mic, Palette, Plus, Search, Shapes, Shuffle, Sparkles, SwatchBook, Upload, Video, Volume2, WandSparkles, X, type LucideIcon } from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Segmented } from "@/components/bench/fields";
import { IconButton } from "@/components/bench/icon-button";
import { Empty } from "@/components/bench/panel";
import { draggable } from "@/components/library/drag";
import { PresetThumb } from "@/components/library/preset-thumb";
import { CaptionThumb, EffectThumb, GraphicThumb, LookThumb, LoopThumb, MotionThumb, MoveThumb, RecipeThumb, StageThumb, Tile, TransitionThumb } from "@/components/library/thumbs";
import { addFile, addGraphic, addMusic, addSound, applyCaptionStyle, applyLook, applyLoop, applyMotion, applyMove, applyPreset, applyRecipe, applyStage, applyTransition, applyTransitionEverywhere, swapGraphic } from "@/components/studio/actions";
import { applyEffect, selectedTargets, targetName } from "@/components/studio/effect-actions";
import { Button } from "@/components/ui/button";
import { followHere, forgetDirection, studyFiles } from "@/components/directions/actions";
import { DirectionButtons, DirectionList } from "@/components/directions/direction-list";
import { newMap } from "@/components/maps/actions";
import { newTemplate, putTemplateOn, takeTemplateOff, templateOn } from "@/components/templates/actions";
import { TemplateButtons, TemplateList } from "@/components/templates/template-list";
import { useElementSize } from "@/hooks/use-element-size";
import { STAGE_NAMES } from "@/lib/edl/stage";
import { CAPTION_TEMPLATES, LOOK_NAMES, LOOP_NAMES, MOTION_NAMES, MOVE_NAMES, MUSIC, SOUNDS, type SoundTemplate } from "@/lib/library/animations";
import { EFFECT_GROUPS, EFFECT_TEMPLATES, type EffectGroup, type EffectTemplate } from "@/lib/library/effects";
import { GRAPHIC_CATEGORIES, GRAPHICS, type GraphicCategory, type GraphicTemplate } from "@/lib/library/graphics";
import { MOTION_CATEGORIES, MOTION_TEMPLATES } from "@/lib/library/motion";
import { RECIPES, type Recipe } from "@/lib/library/recipes";
import { TRANSITION_CATEGORIES, TRANSITIONS, type TransitionCategory } from "@/lib/library/transitions";
import { cn } from "@/lib/utils";
import type { MotionCategory } from "@/remotion/graphics/define";
import { PRESETS } from "@/remotion/presets";
import { useDirections } from "@/store/direction-store";
import { useProjectStore } from "@/store/project-store";
import { useTemplates } from "@/store/template-store";
import { setUi, useUiStore, type LibrarySection } from "@/store/ui-store";
import { CAMERA_MOVES, LOOKS, LOOP_KINDS, MOTION_KINDS, STAGES, type PresetId } from "@/types/timeline";

const SECTIONS: { id: LibrarySection; label: string; icon: LucideIcon }[] = [
  { id: "templates", label: "Templates", icon: BadgeCheck },
  { id: "directions", label: "Directions", icon: Compass },
  { id: "recipes", label: "Recipes", icon: ChefHat },
  { id: "graphics", label: "Graphics", icon: Shapes },
  { id: "motion", label: "Motion", icon: Clapperboard },
  { id: "effects", label: "Effects", icon: WandSparkles },
  { id: "transitions", label: "Transitions", icon: Shuffle },
  { id: "animations", label: "Animate", icon: Sparkles },
  { id: "layouts", label: "Layouts", icon: LayoutTemplate },
  { id: "captions", label: "Captions", icon: Captions },
  { id: "colour", label: "Colour", icon: Palette },
  { id: "camera", label: "Camera", icon: Video },
  { id: "sounds", label: "Sounds", icon: Volume2 },
  { id: "looks", label: "Looks", icon: SwatchBook },
];

const matches = (query: string, ...words: string[]) => {
  const text = words.join(" ").toLowerCase();
  return query.toLowerCase().split(/\s+/).every((part) => text.includes(part));
};

export function LibraryPanel() {
  const section = useUiStore((state) => state.section);
  const [query, setQuery] = useState("");
  const [measure, size] = useElementSize<HTMLDivElement>();
  const files = useRef<HTMLInputElement>(null);
  const roomy = (size?.width ?? 400) > 326;

  return (
    <div ref={measure} data-library className="flex h-full min-h-0">
      <nav aria-label="Library sections" className={cn("flex shrink-0 flex-col gap-0.5 overflow-y-auto border-r p-1 [scrollbar-width:none]", roomy ? "w-[4.5rem]" : "w-10")}>
        {SECTIONS.map(({ id, label, icon: Icon }) => {
          const open = section === id && !query;
          return (
            <button
              key={id}
              type="button"
              aria-current={open}
              aria-label={label}
              title={label}
              onClick={() => {
                setQuery("");
                setUi({ section: id });
              }}
              className={cn("flex shrink-0 flex-col items-center justify-center gap-1 rounded-lg text-[0.65625rem] leading-none outline-none focus-visible:ring-2 focus-visible:ring-ring", roomy ? "h-11.5" : "h-8", open ? "bg-white/12 text-white" : "text-muted-foreground hover:bg-white/6 hover:text-foreground")}
            >
              <Icon className="size-4" strokeWidth={1.7} aria-hidden="true" />
              {roomy ? label : null}
            </button>
          );
        })}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center gap-1.5 p-2">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => event.key === "Escape" && setQuery("")}
              placeholder="Search everything"
              aria-label="Search the library"
              className="h-7.5 w-full rounded-lg border border-input bg-field pr-7 pl-8 outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
            />
            {query ? <IconButton label="Clear search" size="icon-xs" className="absolute top-1/2 right-1 -translate-y-1/2" onClick={() => setQuery("")}><X /></IconButton> : null}
          </div>
          <IconButton label="Add your own pictures, video or sound" onClick={() => files.current?.click()}><Upload /></IconButton>
          <input
            ref={files}
            type="file"
            multiple
            tabIndex={-1}
            aria-label="Add pictures, video or sound"
            accept="image/png,image/jpeg,image/webp,image/svg+xml,video/mp4,video/quicktime,video/webm,audio/*"
            className="sr-only"
            onChange={(event) => {
              for (const file of event.target.files ?? []) addFile(file);
              event.target.value = "";
            }}
          />
        </div>
        <div key={query ? "search" : section} className="thin-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-3">{query.trim() ? <SearchResults query={query.trim()} /> : <SectionView section={section} />}</div>
      </div>
    </div>
  );
}

const Grid = ({ children, single }: { children: ReactNode; single?: boolean }) => (
  <div className={cn("grid gap-x-2 gap-y-2.5", single ? "grid-cols-[repeat(auto-fill,minmax(min(15rem,100%),1fr))]" : "grid-cols-[repeat(auto-fill,minmax(6.6rem,1fr))]")}>{children}</div>
);

function Chips<T extends string>({ label, options, value, onChange }: { label: string; options: readonly T[]; value: T; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="mb-2.5 flex flex-wrap gap-1">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === value}
          onClick={() => onChange(option)}
          className={cn("h-6.5 rounded-full px-2.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring", option === value ? "bg-white font-medium text-black" : "bg-white/6 text-foreground/80 hover:bg-white/12 hover:text-white")}
        >
          {option}
        </button>
      ))}
    </div>
  );
}

const Hint = ({ children }: { children: ReactNode }) => <p className="mb-2.5 px-0.5 text-xs leading-relaxed text-pretty text-muted-foreground">{children}</p>;

function SectionView({ section }: { section: LibrarySection }) {
  const presetId = useProjectStore((state) => state.project!.activePresetId);
  switch (section) {
    case "templates":
      return <TemplatesSection />;
    case "directions":
      return <DirectionsSection />;
    case "recipes":
      return (
        <>
          <Hint>A finished style in one click. Recipes change how the video looks, never what is said, and one undo takes them back.</Hint>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(15rem,100%),1fr))] gap-2.5">{RECIPES.map((recipe) => <RecipeCard key={recipe.id} recipe={recipe} />)}</div>
        </>
      );
    case "graphics":
      return <GraphicsSection presetId={presetId} />;
    case "motion":
      return <MotionSection presetId={presetId} />;
    case "effects":
      return <EffectsSection presetId={presetId} />;
    case "transitions":
      return <TransitionsSection presetId={presetId} />;
    case "animations":
      return <AnimationsSection presetId={presetId} />;
    case "layouts":
      return <LayoutsSection presetId={presetId} />;
    case "colour":
      return (
        <>
          <Hint>Applies to the selected clips, or the one under the playhead.</Hint>
          <Grid>{LOOKS.map((look) => <LookTile key={look} look={look} />)}</Grid>
        </>
      );
    case "camera":
      return (
        <>
          <Hint>Moves the camera across the selected clips. Set the strength in Properties.</Hint>
          <Grid>{CAMERA_MOVES.map((move) => <MoveTile key={move} move={move} />)}</Grid>
        </>
      );
    case "captions":
      return (
        <>
          <Hint>Restyles every caption. The words and timing stay as they are.</Hint>
          <Grid>{CAPTION_TEMPLATES.map((template) => <CaptionTile key={template.id} template={template} presetId={presetId} />)}</Grid>
        </>
      );
    case "sounds":
      return <SoundsSection />;
    case "looks":
      return (
        <>
          <Hint>Changes type, colour and motion for the whole video. Your content and timing stay.</Hint>
          <Grid single>
            {PRESETS.map((preset) => (
              <Tile key={preset.id} name={preset.name} active={preset.id === presetId} onUse={() => applyPreset(preset.id)} wide>
                {(playing) => <PresetThumb presetId={preset.id} playing={playing} />}
              </Tile>
            ))}
          </Grid>
        </>
      );
  }
}

/* ------------------------------------------------------------------ */
/* Brand templates                                                     */
/* ------------------------------------------------------------------ */

function TemplatesSection() {
  const wearing = useProjectStore((state) => templateOn(state.project));
  const count = useTemplates((state) => state.templates.length);
  return (
    <>
      <Hint>Your logo, intro, outro, colours and name straps, ready for every video of a show. Click one to put it on.</Hint>
      <TemplateButtons fromVideo />
      {wearing ? (
        <div className="mt-3 flex items-center gap-2 rounded-xl bg-white/5 p-2.5 text-xs">
          <span className="min-w-0 flex-1 text-pretty">This video wears a template.</span>
          <Button variant="ghost" size="xs" onClick={takeTemplateOff}>Take it off</Button>
        </div>
      ) : null}
      {count > 0 ? <TemplateList use="Put on this video" onUse={putTemplateOn} wearing={wearing} className="mt-3.5 grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]" /> : (
        <button type="button" onClick={newTemplate} className="mt-3.5 flex w-full flex-col items-center gap-1 rounded-xl border border-dashed border-white/20 px-4 py-7 text-center outline-none hover:border-white/50 focus-visible:ring-2 focus-visible:ring-ring">
          <BadgeCheck className="mb-1 size-6 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
          <span className="font-semibold text-white">Make your first template</span>
          <span className="text-xs text-pretty text-muted-foreground">Add a logo, pick an intro, and every video starts dressed.</span>
        </button>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Directions                                                          */
/* ------------------------------------------------------------------ */

function DirectionsSection() {
  const following = useProjectStore((state) => state.chat.direction);
  const count = useDirections((state) => state.directions.length);
  return (
    <>
      <Hint>How a video should feel, taken from videos and pictures you like. Click one to edit this video that way.</Hint>
      <DirectionButtons />
      {following ? (
        <div className="mt-3 flex items-center gap-2 rounded-xl bg-white/5 p-2.5 text-xs">
          <span className="min-w-0 flex-1 text-pretty">This video follows “{following.name}”.</span>
          <Button variant="ghost" size="xs" onClick={forgetDirection}>Stop</Button>
        </div>
      ) : null}
      {count > 0 ? <DirectionList use="Edit this video like" onUse={(direction) => void followHere(direction, { ask: false })} following={following?.id} className="mt-3.5 grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]" /> : (
        <button type="button" onClick={() => studyFiles()} className="mt-3.5 flex w-full flex-col items-center gap-1 rounded-xl border border-dashed border-white/20 px-4 py-7 text-center outline-none hover:border-white/50 focus-visible:ring-2 focus-visible:ring-ring">
          <Compass className="mb-1 size-6 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
          <span className="font-semibold text-white">Show Edith something you like</span>
          <span className="text-xs text-pretty text-muted-foreground">It studies the cuts, colours, captions and sound, and edits yours in the same spirit.</span>
        </button>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Recipes                                                             */
/* ------------------------------------------------------------------ */

function RecipeCard({ recipe }: { recipe: Recipe }) {
  const project = useProjectStore((state) => state.project)!;
  const [playing, setPlaying] = useState(false);
  // Worked out by really applying it, so the picture cannot promise something else.
  const result = useMemo(() => recipe.apply({ ...project, overlays: [], transitions: [], audio: [] }, (prefix) => `${prefix}-preview`), [recipe, project]);
  return (
    <article className="overflow-hidden rounded-xl bg-white/5 ring-1 ring-white/8" onPointerEnter={(event) => event.pointerType === "mouse" && setPlaying(true)} onPointerLeave={() => setPlaying(false)}>
      <div aria-hidden="true" className="relative aspect-[16/7.5] overflow-hidden bg-black"><span className="absolute inset-x-0 top-1/2 aspect-video -translate-y-1/2"><RecipeThumb presetId={result.activePresetId} style={result.captionStyle} grade={result.aRollSegments[0]?.grade} playing={playing} /></span></div>
      <div className="p-3">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold text-white">{recipe.name}</h3>
            <p className="mt-0.5 text-xs text-pretty text-muted-foreground">{recipe.description}</p>
          </div>
          <Button size="xs" aria-label={`Apply ${recipe.name}`} onClick={() => applyRecipe(recipe.id)}>Apply</Button>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-pretty text-foreground/70">{recipe.does.join(", ")}</p>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Graphics                                                            */
/* ------------------------------------------------------------------ */

type AnyTemplate = Omit<GraphicTemplate, "category"> & { category: string };

const GraphicTile = ({ template, presetId, swap }: { template: AnyTemplate; presetId: PresetId; swap?: boolean }) => (
  <Tile name={template.name} item={{ kind: "graphic", id: template.id }} hint={swap ? `Replace the selected graphic with ${template.name}` : undefined} onUse={() => (swap ? swapGraphic(template) : addGraphic(template))}>
    {(playing) => <GraphicThumb template={template} presetId={presetId} playing={playing} />}
  </Tile>
);

/** With a graphic selected, the library can change it instead of adding another. */
function useSwap(): [boolean, ReactNode] {
  const selected = useUiStore((state) => state.selection?.track === "overlay" && state.extra.length === 0);
  const [swap, setSwap] = useState(false);
  const on = selected && swap;
  return [on, selected ? <Segmented key="swap" label="What a click does" value={on ? "swap" : "add"} onChange={(value) => setSwap(value === "swap")} className="mb-2.5" options={[{ value: "add", label: "Add another" }, { value: "swap", label: "Replace selected" }]} /> : null];
}

function GraphicsSection({ presetId }: { presetId: PresetId }) {
  const [category, setCategory] = useState<GraphicCategory>("Titles");
  const [swap, choice] = useSwap();
  return (
    <>
      {choice}
      <Chips label="Graphic types" options={GRAPHIC_CATEGORIES} value={category} onChange={setCategory} />
      <Grid>{GRAPHICS.filter((g) => g.category === category).map((template) => <GraphicTile key={template.id} template={template} presetId={presetId} swap={swap} />)}</Grid>
    </>
  );
}

function MotionSection({ presetId }: { presetId: PresetId }) {
  const [category, setCategory] = useState<MotionCategory>("Text effects");
  const [swap, choice] = useSwap();
  return (
    <>
      {choice}
      <Chips label="Motion graphic types" options={MOTION_CATEGORIES} value={category} onChange={setCategory} />
      {category === "Backdrops" ? <Hint>Drag one below the Video layer and give a clip a layout, and it fills the space around the speaker.</Hint> : null}
      {category === "Maps" ? (
        <>
          <Hint>Fly over the real world, or look around in a 360° photo of a street.</Hint>
          <div className="mb-3 flex flex-wrap gap-1.5">
            <Button variant="secondary" size="sm" onClick={() => newMap()}><MapPinned aria-hidden="true" />Make a map</Button>
            <Button variant="secondary" size="sm" onClick={() => newMap("look_around")}><Rotate3d aria-hidden="true" />Look around</Button>
          </div>
        </>
      ) : null}
      <Grid>{MOTION_TEMPLATES.filter((g) => g.category === category).map((template) => <GraphicTile key={template.id} template={template} presetId={presetId} swap={swap} />)}</Grid>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Effects                                                             */
/* ------------------------------------------------------------------ */

const EffectTile = ({ template, presetId }: { template: EffectTemplate; presetId: PresetId }) => (
  <Tile name={template.name} item={{ kind: "effect", id: template.id }} hint={`${template.about} Click to use it, or drag it onto a clip, a graphic or a layer`} onUse={() => applyEffect(template)}>
    {(playing) => <EffectThumb template={template} presetId={presetId} playing={playing} />}
  </Tile>
);

/** Says in words where the next click will put an effect. */
function useEffectPlace(): string {
  const place = useUiStore((state) => state.effectPlace);
  const selection = useUiStore((state) => state.selection);
  const extra = useUiStore((state) => state.extra.length);
  const project = useProjectStore((state) => state.project)!;
  if (place === "video") return "On all of the footage, for the whole video.";
  if (place === "block") return "On a block of its own at the playhead, over everything behind it.";
  const [first] = selectedTargets(selection);
  if (!first) return "Nothing is selected, so it gets a block of its own at the playhead.";
  return extra > 0 ? `On the ${extra + 1} selected items.` : `On ${targetName(project, first)}.`;
}

function EffectsSection({ presetId }: { presetId: PresetId }) {
  const [group, setGroup] = useState<EffectGroup>("Mixes");
  const place = useUiStore((state) => state.effectPlace);
  const where = useEffectPlace();
  return (
    <>
      <Segmented label="Where an effect goes" value={place} onChange={(effectPlace) => setUi({ effectPlace })} className="mb-1.5" options={[{ value: "selected", label: "Selection" }, { value: "block", label: "Own block" }, { value: "video", label: "All footage" }]} />
      <p aria-live="polite" className="mb-2.5 px-0.5 text-xs text-pretty text-muted-foreground">{where}</p>
      <Chips label="Effect types" options={EFFECT_GROUPS} value={group} onChange={setGroup} />
      {group === "Areas" ? <Hint>These work on part of the picture. Drag the shape over what matters, and key its position to follow it.</Hint> : null}
      {group === "Graphics" ? <Hint>Made for one graphic. Select it first.</Hint> : null}
      <Grid>{EFFECT_TEMPLATES.filter((t) => t.group === group).map((template) => <EffectTile key={template.id} template={template} presetId={presetId} />)}</Grid>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Transitions and movement                                            */
/* ------------------------------------------------------------------ */

function useCurrentTransition() {
  const active = useUiStore((state) => (state.selection?.track === "transition" ? state.selection.id : null));
  return useProjectStore((state) => state.project!.transitions.find((t) => t.id === active));
}

function TransitionTile({ template, presetId }: { template: (typeof TRANSITIONS)[number]; presetId: PresetId }) {
  const current = useCurrentTransition();
  const on = current !== undefined && current.kind === template.kind && (current.direction ?? template.direction) === template.direction && (current.color ?? template.color) === template.color;
  return (
    <Tile name={template.name} item={{ kind: "transition", id: template.id }} active={on} onUse={() => applyTransition(template)}>
      {(playing) => <TransitionThumb template={template} presetId={presetId} playing={playing} />}
    </Tile>
  );
}

function TransitionsSection({ presetId }: { presetId: PresetId }) {
  const [category, setCategory] = useState<TransitionCategory>("Modern");
  const current = useCurrentTransition();
  const chosen = current && current.kind !== "preset" ? current : null;
  return (
    <>
      <Hint>Goes on the selected cut, or the one nearest the playhead, and plays once so you can see it.</Hint>
      {chosen ? <Button variant="secondary" size="sm" className="mb-2.5" onClick={() => chosen.kind !== "preset" && applyTransitionEverywhere({ ...chosen, kind: chosen.kind, frames: chosen.durationInFrames })}>Use the selected one on every cut</Button> : null}
      <Chips label="Transition types" options={TRANSITION_CATEGORIES} value={category} onChange={setCategory} />
      <Grid>{TRANSITIONS.filter((t) => t.category === category).map((template) => <TransitionTile key={template.id} template={template} presetId={presetId} />)}</Grid>
    </>
  );
}

function AnimationsSection({ presetId }: { presetId: PresetId }) {
  const [edge, setEdge] = useState<"in" | "out" | "loop">("in");
  const selected = useUiStore((state) => (state.selection?.track === "overlay" ? state.selection.id : null));
  const motion = useProjectStore((state) => state.project!.overlays.find((o) => o.id === selected)?.motion);
  return (
    <>
      <Segmented label="When it plays" value={edge} onChange={setEdge} className="mb-2.5" options={[{ value: "in", label: "In" }, { value: "out", label: "Out" }, { value: "loop", label: "Loop" }]} />
      {selected ? null : <Hint>Select a graphic first, or drag an animation onto one.</Hint>}
      <Grid>
        {edge === "loop"
          ? LOOP_KINDS.map((kind) => (
              <Tile key={kind} name={LOOP_NAMES[kind]} item={{ kind: "loop", loop: kind }} active={(motion?.loop?.kind ?? "none") === kind && selected !== null} onUse={() => applyLoop(kind)}>
                {(playing) => <LoopThumb kind={kind} presetId={presetId} playing={playing} />}
              </Tile>
            ))
          : MOTION_KINDS.map((kind) => (
              <Tile key={kind} name={MOTION_NAMES[kind]} item={{ kind: "motion", edge, motion: kind }} active={motion?.[edge]?.kind === kind} onUse={() => applyMotion(edge, kind)}>
                {(playing) => <MotionThumb kind={kind} edge={edge} presetId={presetId} playing={playing} />}
              </Tile>
            ))}
      </Grid>
    </>
  );
}

function LayoutsSection({ presetId }: { presetId: PresetId }) {
  const overlay = useUiStore((state) => (state.selection?.track === "overlay" ? state.selection.id : null));
  const clip = useUiStore((state) => (state.selection?.track === "aroll" ? state.selection.id : null));
  const current = useProjectStore((state) => (overlay ? state.project!.overlays.find((o) => o.id === overlay)?.stage : clip ? state.project!.aRollSegments.find((s) => s.id === clip)?.stage : undefined));
  return (
    <>
      <Hint>{overlay ? "The speaker moves like this while the selected graphic is on screen, then moves back." : "Where the speaker sits. Applies to the selected clips, or the one under the playhead."}</Hint>
      <Grid>
        {STAGES.map((stage) => (
          <Tile key={stage} name={STAGE_NAMES[stage]} item={{ kind: "stage", stage }} active={(overlay ?? clip) !== null && (current ?? "full") === stage} onUse={() => applyStage(stage)}>
            {() => <StageThumb stage={stage} presetId={presetId} />}
          </Tile>
        ))}
      </Grid>
    </>
  );
}

const LookTile = ({ look }: { look: (typeof LOOKS)[number] }) => (
  <Tile name={LOOK_NAMES[look]} item={{ kind: "look", look }} onUse={() => applyLook(look)}>{() => <LookThumb look={look} />}</Tile>
);
const MoveTile = ({ move }: { move: (typeof CAMERA_MOVES)[number] }) => (
  <Tile name={MOVE_NAMES[move]} item={{ kind: "move", move }} onUse={() => applyMove(move)}>{(playing) => <MoveThumb kind={move} playing={playing} />}</Tile>
);
function CaptionTile({ template, presetId }: { template: (typeof CAPTION_TEMPLATES)[number]; presetId: PresetId }) {
  const active = useProjectStore((state) => {
    const style = state.project!.captionStyle;
    if (!template.style || !style) return template.style === null && style === undefined;
    const keys = new Set([...Object.keys(template.style), ...Object.keys(style)]) as Set<keyof typeof style>;
    return [...keys].every((key) => style[key] === template.style![key]);
  });
  return <Tile name={template.name} active={active} onUse={() => applyCaptionStyle(template)}>{(playing) => <CaptionThumb template={template} presetId={presetId} playing={playing} />}</Tile>;
}

/* ------------------------------------------------------------------ */
/* Sounds                                                              */
/* ------------------------------------------------------------------ */

/** The piece of music being tried out. One at a time, and pressing it again stops it. */
let trying: HTMLAudioElement | null = null;

function SoundRow({ sound, music }: { sound: SoundTemplate; music?: boolean }) {
  const play = () => {
    const again = trying?.getAttribute("src") === sound.src && !trying.paused;
    trying?.pause();
    trying = null;
    if (again) return;
    const audio = new Audio(sound.src);
    audio.volume = sound.volume;
    if (music) trying = audio;
    void audio.play().catch(() => undefined);
  };
  return (
    <li className="group/sound flex h-9 items-center gap-2 rounded-lg px-1 hover:bg-white/6" {...(music ? {} : draggable({ kind: "sound", id: sound.id }))}>
      <IconButton label={`Play ${sound.name}`} onClick={play}><Volume2 /></IconButton>
      <span className="flex-1 truncate">{sound.name}</span>
      <span className="font-mono text-[0.6875rem] text-muted-foreground tabular">{(sound.frames / 30).toFixed(1)} s</span>
      <IconButton label={music ? `Put ${sound.name} under the whole video` : `Add ${sound.name} at the playhead`} onClick={() => (music ? addMusic(sound) : addSound(sound))}><Plus /></IconButton>
    </li>
  );
}

function SoundsSection() {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <div className="mb-3 rounded-xl bg-white/5 p-3">
        <p className="font-semibold">Music</p>
        <p className="mt-0.5 mb-2.5 text-xs text-pretty text-muted-foreground">Goes under the whole video, fades at both ends and dips while someone is speaking.</p>
        <Button variant="secondary" size="sm" onClick={() => input.current?.click()}><Upload aria-hidden="true" />Add a track</Button>
        <input ref={input} type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg" tabIndex={-1} aria-label="Add music" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) addFile(file, { atFrame: 0 }); }} />
      </div>
      <h3 className="mb-1 px-1 text-xs text-muted-foreground">Music to begin with</h3>
      <ul className="mb-3">{MUSIC.map((track) => <SoundRow key={track.id} sound={track} music />)}</ul>
      <div className="mb-3 rounded-xl bg-white/5 p-3">
        <p className="font-semibold">Voice-over</p>
        <p className="mt-0.5 mb-2.5 text-xs text-pretty text-muted-foreground">Speak while the video plays. The recording lands at the playhead, on a layer of its own.</p>
        <Button variant="secondary" size="sm" onClick={() => setUi({ recorder: true })}><Mic aria-hidden="true" />Record</Button>
      </div>
      <h3 className="mb-1 px-1 text-xs text-muted-foreground">Sound effects</h3>
      <ul>{SOUNDS.map((sound) => <SoundRow key={sound.id} sound={sound} />)}</ul>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Search                                                              */
/* ------------------------------------------------------------------ */

function SearchResults({ query }: { query: string }) {
  const presetId = useProjectStore((state) => state.project!.activePresetId);
  const graphics = GRAPHICS.filter((g) => matches(query, g.name, g.category, g.block.type.replace(/_/g, " ")));
  const motion = MOTION_TEMPLATES.filter((g) => matches(query, g.name, g.category, "motion", g.block.type === "motion" ? g.block.props.kind.replace(/_/g, " ") : ""));
  const transitions = TRANSITIONS.filter((t) => matches(query, t.name, t.category, "transition"));
  const effects = EFFECT_TEMPLATES.filter((t) => matches(query, t.name, t.about, t.group, "effect", ...t.seeds.map((e) => e.kind.replace(/_/g, " "))));
  const motions = MOTION_KINDS.filter((kind) => matches(query, MOTION_NAMES[kind], "animation entrance"));
  const looks = LOOKS.filter((look) => matches(query, LOOK_NAMES[look], "colour color look"));
  const moves = CAMERA_MOVES.filter((move) => matches(query, MOVE_NAMES[move], "camera"));
  const stages = STAGES.filter((stage) => matches(query, STAGE_NAMES[stage], "layout speaker"));
  const captions = CAPTION_TEMPLATES.filter((c) => matches(query, c.name, "caption"));
  const sounds = SOUNDS.filter((s) => matches(query, s.name, "sound"));
  const recipes = RECIPES.filter((r) => matches(query, r.name, r.description, "recipe style"));
  const groups: [string, ReactNode[]][] = [
    ["Graphics", graphics.map((template) => <GraphicTile key={template.id} template={template} presetId={presetId} />)],
    ["Motion graphics", motion.map((template) => <GraphicTile key={template.id} template={template} presetId={presetId} />)],
    ["Effects", effects.map((template) => <EffectTile key={template.id} template={template} presetId={presetId} />)],
    ["Transitions", transitions.map((template) => <TransitionTile key={template.id} template={template} presetId={presetId} />)],
    ["Entrances", motions.map((kind) => <Tile key={kind} name={MOTION_NAMES[kind]} item={{ kind: "motion", edge: "in", motion: kind }} onUse={() => applyMotion("in", kind)}>{(playing) => <MotionThumb kind={kind} edge="in" presetId={presetId} playing={playing} />}</Tile>)],
    ["Layouts", stages.map((stage) => <Tile key={stage} name={STAGE_NAMES[stage]} item={{ kind: "stage", stage }} onUse={() => applyStage(stage)}>{() => <StageThumb stage={stage} presetId={presetId} />}</Tile>)],
    ["Colour", looks.map((look) => <LookTile key={look} look={look} />)],
    ["Camera", moves.map((move) => <MoveTile key={move} move={move} />)],
    ["Captions", captions.map((template) => <CaptionTile key={template.id} template={template} presetId={presetId} />)],
  ];
  const found = groups.filter(([, items]) => items.length > 0);
  if (found.length === 0 && sounds.length === 0 && recipes.length === 0) return <Empty title={`Nothing called “${query}”`}>Try a shorter word, such as “title”, “zoom” or “chart”.</Empty>;
  return (
    <div className="space-y-4">
      {recipes.length > 0 ? <section><h3 className="mb-1.5 px-0.5 text-xs text-muted-foreground">Recipes</h3><div className="space-y-2">{recipes.map((recipe) => <RecipeCard key={recipe.id} recipe={recipe} />)}</div></section> : null}
      {found.map(([title, items]) => (
        <section key={title}>
          <h3 className="mb-1.5 px-0.5 text-xs text-muted-foreground">{title}</h3>
          <Grid>{items}</Grid>
        </section>
      ))}
      {sounds.length > 0 ? (
        <section>
          <h3 className="mb-1 px-1 text-xs text-muted-foreground">Sounds</h3>
          <ul>{sounds.map((sound) => <SoundRow key={sound.id} sound={sound} />)}</ul>
        </section>
      ) : null}
    </div>
  );
}
