"use client";

import { Captions, Clapperboard, Palette, Plus, Search, Shapes, Shuffle, Sparkles, Upload, Video, Volume2, X, type LucideIcon } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Segmented } from "@/components/bench/fields";
import { IconButton } from "@/components/bench/icon-button";
import { Empty } from "@/components/bench/panel";
import { draggable } from "@/components/library/drag";
import { CaptionThumb, GraphicThumb, LookThumb, LoopThumb, MotionThumb, MoveThumb, Tile, TransitionThumb } from "@/components/library/thumbs";
import { PresetThumb } from "@/components/library/preset-thumb";
import { addFile, addGraphic, addSound, applyCaptionStyle, applyLook, applyLoop, applyMotion, applyMove, applyPreset, applyTransition } from "@/components/studio/actions";
import { Button } from "@/components/ui/button";
import { CAPTION_TEMPLATES, LOOK_NAMES, LOOP_NAMES, MOTION_NAMES, MOVE_NAMES, SOUNDS, type SoundTemplate } from "@/lib/library/animations";
import { GRAPHIC_CATEGORIES, GRAPHICS, type GraphicCategory } from "@/lib/library/graphics";
import { TRANSITION_CATEGORIES, TRANSITIONS, type TransitionCategory } from "@/lib/library/transitions";
import { cn } from "@/lib/utils";
import { PRESETS } from "@/remotion/presets";
import { useProjectStore } from "@/store/project-store";
import { setUi, useUiStore, type LibrarySection } from "@/store/ui-store";
import { CAMERA_MOVES, LOOKS, LOOP_KINDS, MOTION_KINDS, type PresetId } from "@/types/timeline";

const SECTIONS: { id: LibrarySection; label: string; icon: LucideIcon }[] = [
  { id: "graphics", label: "Graphics", icon: Shapes },
  { id: "transitions", label: "Transitions", icon: Shuffle },
  { id: "animations", label: "Animate", icon: Sparkles },
  { id: "colour", label: "Colour", icon: Palette },
  { id: "camera", label: "Camera", icon: Video },
  { id: "captions", label: "Captions", icon: Captions },
  { id: "sounds", label: "Sounds", icon: Volume2 },
  { id: "looks", label: "Looks", icon: Clapperboard },
];

const matches = (query: string, ...words: string[]) => {
  const text = words.join(" ").toLowerCase();
  return query.toLowerCase().split(/\s+/).every((part) => text.includes(part));
};

export function LibraryPanel() {
  const section = useUiStore((state) => state.section);
  const [query, setQuery] = useState("");
  const files = useRef<HTMLInputElement>(null);

  return (
    <div className="flex min-h-0 flex-1">
      <nav aria-label="Library sections" className="flex w-[4.25rem] shrink-0 flex-col gap-0.5 overflow-y-auto border-r p-1 [scrollbar-width:none]">
        {SECTIONS.map(({ id, label, icon: Icon }) => {
          const open = section === id && !query;
          return (
            <button
              key={id}
              type="button"
              aria-current={open}
              onClick={() => {
                setQuery("");
                setUi({ section: id });
              }}
              className={cn("flex shrink-0 flex-col items-center gap-1 rounded-md py-2 text-[11px] leading-none outline-none focus-visible:ring-2 focus-visible:ring-ring", open ? "bg-white/12 text-white" : "text-muted-foreground hover:bg-white/6 hover:text-foreground")}
            >
              <Icon className="size-4.5" strokeWidth={1.6} aria-hidden="true" />
              {label}
            </button>
          );
        })}
        <button type="button" onClick={() => files.current?.click()} className="mt-auto flex shrink-0 flex-col items-center gap-1 rounded-md py-2 text-[11px] leading-none text-muted-foreground outline-none hover:bg-white/6 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          <Upload className="size-4.5" strokeWidth={1.6} aria-hidden="true" />
          Upload
        </button>
        <input
          ref={files}
          type="file"
          multiple
          tabIndex={-1}
          aria-label="Add pictures, video or sound"
          accept="image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm,audio/*"
          className="sr-only"
          onChange={(event) => {
            for (const file of event.target.files ?? []) addFile(file);
            event.target.value = "";
          }}
        />
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="relative shrink-0 p-2">
          <Search className="absolute top-1/2 left-4 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => event.key === "Escape" && setQuery("")}
            placeholder="Search the library"
            aria-label="Search the library"
            className="h-7 w-full rounded-md border border-input bg-field pr-7 pl-7 outline-none placeholder:text-[#747474] focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? <IconButton label="Clear search" size="icon-xs" className="absolute top-1/2 right-3 -translate-y-1/2" onClick={() => setQuery("")}><X /></IconButton> : null}
        </div>
        <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-3">{query.trim() ? <SearchResults query={query.trim()} /> : <SectionView section={section} />}</div>
      </div>
    </div>
  );
}

const Grid = ({ children, single }: { children: ReactNode; single?: boolean }) => (
  <div className={cn("grid gap-x-2 gap-y-2.5", single ? "grid-cols-1" : "grid-cols-[repeat(auto-fill,minmax(7.25rem,1fr))]")}>{children}</div>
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
          className={cn("h-6 rounded-md px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring", option === value ? "bg-[#454545] text-white" : "text-muted-foreground hover:bg-white/8 hover:text-foreground")}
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
    case "graphics":
      return <GraphicsSection presetId={presetId} />;
    case "transitions":
      return <TransitionsSection presetId={presetId} />;
    case "animations":
      return <AnimationsSection presetId={presetId} />;
    case "colour":
      return (
        <>
          <Hint>Applies to the selected clip, or the one under the playhead.</Hint>
          <Grid>{LOOKS.map((look) => <LookTile key={look} look={look} />)}</Grid>
        </>
      );
    case "camera":
      return (
        <>
          <Hint>Moves the camera across the selected clip. Set the strength in Properties.</Hint>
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

const GraphicTile = ({ template, presetId }: { template: (typeof GRAPHICS)[number]; presetId: PresetId }) => (
  <Tile name={template.name} item={{ kind: "graphic", id: template.id }} onUse={() => addGraphic(template)}>
    {(playing) => <GraphicThumb template={template} presetId={presetId} playing={playing} />}
  </Tile>
);

function GraphicsSection({ presetId }: { presetId: PresetId }) {
  const [category, setCategory] = useState<GraphicCategory>("Titles");
  return (
    <>
      <Chips label="Graphic types" options={GRAPHIC_CATEGORIES} value={category} onChange={setCategory} />
      <Grid>{GRAPHICS.filter((g) => g.category === category).map((template) => <GraphicTile key={template.id} template={template} presetId={presetId} />)}</Grid>
    </>
  );
}

function TransitionTile({ template, presetId }: { template: (typeof TRANSITIONS)[number]; presetId: PresetId }) {
  const active = useUiStore((state) => state.selection?.track === "transition" ? state.selection.id : null);
  const current = useProjectStore((state) => state.project!.transitions.find((t) => t.id === active));
  const on = current !== undefined && current.kind === template.kind && (current.direction ?? template.direction) === template.direction && (current.color ?? template.color) === template.color;
  return (
    <Tile name={template.name} item={{ kind: "transition", id: template.id }} active={on} onUse={() => applyTransition(template)}>
      {(playing) => <TransitionThumb template={template} presetId={presetId} playing={playing} />}
    </Tile>
  );
}

function TransitionsSection({ presetId }: { presetId: PresetId }) {
  const [category, setCategory] = useState<TransitionCategory>("Dissolve");
  return (
    <>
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
      {selected ? null : <Hint>Select a graphic on the timeline, or drag an animation onto one.</Hint>}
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

function SoundRow({ sound }: { sound: SoundTemplate }) {
  const play = () => {
    const audio = new Audio(sound.src);
    audio.volume = sound.volume;
    void audio.play().catch(() => undefined);
  };
  return (
    <li className="group/sound flex h-9 items-center gap-2 rounded-md pr-1 pl-1 hover:bg-white/6" {...draggable({ kind: "sound", id: sound.id })}>
      <IconButton label={`Play ${sound.name}`} onClick={play}><Volume2 /></IconButton>
      <span className="flex-1 truncate">{sound.name}</span>
      <span className="text-xs text-muted-foreground tabular">{(sound.frames / 30).toFixed(1)} s</span>
      <IconButton label={`Add ${sound.name} at the playhead`} onClick={() => addSound(sound)}><Plus /></IconButton>
    </li>
  );
}

function SoundsSection() {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <div className="mb-3 rounded-md bg-white/5 p-3">
        <p className="font-semibold">Music</p>
        <p className="mt-0.5 mb-2.5 text-xs text-pretty text-muted-foreground">Goes under the whole video, fades at both ends and dips while someone is speaking.</p>
        <Button variant="secondary" size="sm" onClick={() => input.current?.click()}><Upload aria-hidden="true" />Add a track</Button>
        <input ref={input} type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg" tabIndex={-1} aria-label="Add music" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) addFile(file, 0); }} />
      </div>
      <h3 className="mb-1 px-1 text-xs text-muted-foreground">Sound effects</h3>
      <ul>{SOUNDS.map((sound) => <SoundRow key={sound.id} sound={sound} />)}</ul>
    </>
  );
}

function SearchResults({ query }: { query: string }) {
  const presetId = useProjectStore((state) => state.project!.activePresetId);
  const graphics = GRAPHICS.filter((g) => matches(query, g.name, g.category, g.block.type.replace(/_/g, " ")));
  const transitions = TRANSITIONS.filter((t) => matches(query, t.name, t.category, "transition"));
  const motions = MOTION_KINDS.filter((kind) => matches(query, MOTION_NAMES[kind], "animation"));
  const looks = LOOKS.filter((look) => matches(query, LOOK_NAMES[look], "colour color look"));
  const moves = CAMERA_MOVES.filter((move) => matches(query, MOVE_NAMES[move], "camera"));
  const captions = CAPTION_TEMPLATES.filter((c) => matches(query, c.name, "caption"));
  const sounds = SOUNDS.filter((s) => matches(query, s.name, "sound"));
  const groups: [string, ReactNode[]][] = [
    ["Graphics", graphics.map((template) => <GraphicTile key={template.id} template={template} presetId={presetId} />)],
    ["Transitions", transitions.map((template) => <TransitionTile key={template.id} template={template} presetId={presetId} />)],
    ["Entrances", motions.map((kind) => <Tile key={kind} name={MOTION_NAMES[kind]} item={{ kind: "motion", edge: "in", motion: kind }} onUse={() => applyMotion("in", kind)}>{(playing) => <MotionThumb kind={kind} edge="in" presetId={presetId} playing={playing} />}</Tile>)],
    ["Colour", looks.map((look) => <LookTile key={look} look={look} />)],
    ["Camera", moves.map((move) => <MoveTile key={move} move={move} />)],
    ["Captions", captions.map((template) => <CaptionTile key={template.id} template={template} presetId={presetId} />)],
  ];
  const found = groups.filter(([, items]) => items.length > 0);
  if (found.length === 0 && sounds.length === 0) return <Empty title={`Nothing called “${query}”`}>Try a shorter word, such as “title”, “zoom” or “chart”.</Empty>;
  return (
    <div className="space-y-4">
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
