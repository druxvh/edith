"use client";

import { Player, type PlayerRef } from "@remotion/player";
import { ArrowLeft, ArrowRight, Car, Footprints, Loader2, Locate, Move3d, Play, Plane, Plus, Route, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { SliderRow, TextField } from "@/components/bench/fields";
import { PickList } from "@/components/directions/pick-list";
import { closeStudio, fitLength, mapBlock, plannedSeconds, setMap, stopAt } from "@/components/maps/actions";
import { LiveMap, STEEPEST } from "@/components/maps/live-map";
import { PlaceSearch } from "@/components/maps/place-search";
import { StreetStudio } from "@/components/maps/street-studio";
import { Holding } from "@/components/monitor/holding";
import { Control } from "@/components/properties/motion-form";
import { useJob } from "@/components/settings/model-status";
import { openJob } from "@/components/settings/models-page";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useElementSize } from "@/hooks/use-element-size";
import { findRoute } from "@/lib/client/api";
import { shorten } from "@/lib/library/names";
import { makeStop } from "@/lib/map/stops";
import { cn } from "@/lib/utils";
import { MainComposition } from "@/remotion/MainComposition";
import { graphicDef, graphicParams } from "@/remotion/graphics";
import { tone } from "@/remotion/graphics/kit";
import { angleBetween, flightSeconds, STEEPEST_OVER_MOUNTAINS, type MapCamera } from "@/remotion/maps/camera";
import { loadCountries } from "@/remotion/maps/countries";
import { BASES, coloursFor, groundColours, plainHex, type MapBase, type MapLook } from "@/remotion/maps/style";
import { themeOf } from "@/remotion/theme-of";
import { useProjectStore } from "@/store/project-store";
import { useUiStore } from "@/store/ui-store";
import { MAX_STOPS, type MapStop, type Param, type TimelineProject } from "@/types/timeline";

/** Where maps and 360° views are put together. Everything done here is on the timeline at once, and can be undone there. */
export function MapStudio() {
  const id = useUiStore((state) => state.studio);
  const block = useProjectStore((state) => mapBlock(state.project, id));
  const street = block?.props.kind === "look_around";
  return (
    <Dialog open={block !== undefined} onOpenChange={(open) => { if (!open) closeStudio(); }}>
      <DialogContent className="flex h-[min(820px,calc(100dvh-1.5rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(82rem,calc(100%-1.5rem))]" 
        // Whoever opens this wants to name a place. On a phone that would bring up the keyboard over half of the map.
        onOpenAutoFocus={(event) => { event.preventDefault(); const studio = event.currentTarget as HTMLElement; (window.matchMedia("(pointer: fine)").matches ? (studio.querySelector<HTMLElement>('[role="combobox"]') ?? studio) : studio).focus(); }}
        // The first Escape clears what was typed into the search.
        onEscapeKeyDown={(event) => { const field = event.target; if (field instanceof HTMLInputElement && field.getAttribute("role") === "combobox" && field.value) event.preventDefault(); }}
      >
        <DialogTitle className="flex h-11 shrink-0 items-center border-b px-4 text-sm font-semibold">{street ? "Look around" : "Map studio"}</DialogTitle>
        <DialogDescription className="sr-only">{street ? "Choose a 360° photo, and where the view begins and ends" : "Choose places, and how the camera sees each of them"}</DialogDescription>
        {block && !street ? <Journey key={block.id} id={block.id} /> : null}
        {block && street ? <StreetStudio key={block.id} id={block.id} /> : null}
      </DialogContent>
    </Dialog>
  );
}

const PAGES = ["Place", "Map", "Signs"] as const;
type Page = (typeof PAGES)[number];

function Journey({ id }: { id: string }) {
  const block = useProjectStore((state) => mapBlock(state.project, id))!;
  const project = useProjectStore((state) => state.project)!;
  const [chosen, setActive] = useState(0);
  const [page, setPage] = useState<Page>("Place");
  const [playing, setPlaying] = useState(false);
  const params = useMemo(() => graphicParams("map_journey", block.props.params), [block.props.params]);
  const stops = params.stops as MapStop[];
  const active = Math.min(chosen, stops.length - 1);
  const palette = useMemo(() => themeOf(project).palette, [project]);
  const look = useMemo<Omit<MapLook, "areas" | "maptiler">>(() => ({ base: params.map as MapBase, ...coloursFor(palette, tone(palette, String(params.color))), buildings: Boolean(params.buildings), names: params.names as MapLook["names"], borders: params.borders as MapLook["borders"], relief: Number(params.relief), globe: Boolean(params.globe) }), [params, palette]);

  const set = (key: string, value: Param, label = "Changed the map") => setMap(id, { [key]: value }, { field: key, label });
  const setStops = (next: MapStop[], field: string, label: string) => setMap(id, { stops: next }, { field, label });
  const change = (index: number, patch: Partial<MapStop>, field: string, label = "Changed a place on the map") => setStops(stops.map((s, i) => (i === index ? { ...s, ...patch } : s)), `${field}:${index}`, label);
  const add = (stop: MapStop) => {
    if (stops.length >= MAX_STOPS) return void toast(`A journey has room for ${MAX_STOPS} places.`);
    setStops([...stops.slice(0, active + 1), stop, ...stops.slice(active + 1).map((s, i) => (i === 0 ? { ...s, path: undefined, travel: flightSeconds(stop, s) } : s))], `add:${stops.length}`, `Added ${stop.name || "a place"} to the map`);
    setActive(active + 1);
    setPage("Place");
    setPlaying(false);
  };
  const remove = (index: number) => {
    if (stops.length < 2) return;
    setStops(stops.filter((_, i) => i !== index).map((s, i) => (i === index ? { ...s, path: undefined } : s)), `remove:${stops.length}`, `Took ${stops[index].name || "a place"} off the map`);
    setActive(Math.max(0, index - 1));
  };
  const move = (index: number, by: -1 | 1) => {
    const to = index + by;
    if (to < 0 || to >= stops.length) return;
    const next = [...stops];
    [next[index], next[to]] = [next[to], next[index]];
    // Roads lead from one place to the next, and those have changed.
    setStops(next.map((s, i) => (i >= Math.min(index, to) && i <= Math.max(index, to) + 1 ? { ...s, path: undefined } : s)), `move:${Date.now()}`, "Changed the order of places");
    setActive(to);
  };
  /** Puts a road that was found between the two places it was asked for. By then they may have been renamed, or be somewhere else. */
  const lay = (path: string, from: MapStop, to: MapStop) => {
    const block = mapBlock(useProjectStore.getState().project, id);
    const now = block ? (graphicParams("map_journey", block.props.params).stops as MapStop[]) : [];
    const same = (a: MapStop, b: MapStop) => a.lng === b.lng && a.lat === b.lat;
    const at = now.findIndex((s, i) => i > 0 && same(s, to) && same(now[i - 1], from));
    if (at === -1) return void toast("One of the places has moved since, so the road was left out.");
    setMap(id, { line: "ground", stops: now.map((s, i) => (i === at ? { ...s, path } : s)) }, { field: "road", label: "Put a road on the map" });
  };
  const tidy = ({ lng, lat }: { lng: number; lat: number }) => ({ lng: Number(Math.max(-180, Math.min(180, lng)).toFixed(5)), lat: Number(Math.max(-85, Math.min(85, lat)).toFixed(5)) });
  const seen = ({ lng, lat, zoom, pitch, bearing }: MapCamera) => change(active, { view: angleBetween({ lng, lat }, stops[active]) < 2e-7 * 2 ** Math.max(0, 16 - zoom) ? undefined : tidy({ lng, lat }), zoom: Number(Math.max(0, Math.min(20, zoom)).toFixed(2)), pitch: Number(Math.min(80, pitch).toFixed(1)), bearing: Number(Math.max(-360, Math.min(360, bearing)).toFixed(1)) }, "view", `Set how ${stops[active].name || "the place"} is seen`);

  const [planned, long] = [plannedSeconds(block.props.params), block.durationInFrames / project.fps];
  return (
    <>
      <div className="flex min-h-0 flex-1 max-md:flex-col">
        <section aria-label="The journey" className="flex min-h-0 min-w-0 flex-col gap-2 bg-black/35 p-2.5 max-md:h-[52%] max-md:shrink-0 md:flex-1">
          <div className="relative min-h-0 flex-1">
            {playing ? <Played project={project} id={id} /> : (
              <LiveMap look={look} stops={stops} active={active} areas={(params.areas as string[]).filter((a) => a.trim())} areaColor={plainHex(tone(palette, String(params.areaColor)), "#FF7A3D")} line={String(params.line)} color={look.accent} onActive={(i) => { setActive(i); setPage("Place"); }} onView={seen} onPlace={(i, place, view) => setStops(stops.map((s, k) => (k === i ? { ...s, ...tidy(place), view: view && tidy(view), path: undefined } : k === i + 1 ? { ...s, path: undefined } : s)), `place:${i}`, `Moved ${stops[i].name || "a place"} on the map`)}>
                <PlaceSearch placeholder="Add a place: a city, a street, a building" onPick={(place) => add(stopAt(place, active + 1, stops[active]))} className="absolute top-2.5 left-2.5 w-[min(22rem,calc(100%-1.25rem))]" />
                <p className="pointer-events-none absolute bottom-2.5 left-2.5 flex items-center gap-2 rounded-lg bg-[#101012]/88 px-3 py-1.5 text-xs text-foreground shadow-lg ring-1 ring-white/12 max-lg:hidden"><Move3d className="size-3.5 text-muted-foreground" aria-hidden="true" />Drag the map to frame {stops[active].name || "this place"}, or drag its number to put it somewhere else</p>
              </LiveMap>
            )}
          </div>
          <ol className="thin-scroll flex shrink-0 items-stretch gap-1 overflow-x-auto" aria-label="Places in order">
            {stops.map((stop, i) => (
              <li key={i} className="flex shrink-0 items-stretch gap-1">
                {i > 0 ? <span className="flex w-9 flex-col items-center justify-center text-[0.625rem] text-muted-foreground tabular" title={`${(stop.travel ?? 2.6).toFixed(1)} seconds on the way`}>{stop.path && params.line === "ground" ? <Route className="size-3.5" aria-hidden="true" /> : <Plane className="size-3.5" aria-hidden="true" />}{(stop.travel ?? 2.6).toFixed(1)} s</span> : null}
                <button type="button" aria-pressed={i === active && !playing} onClick={() => { setActive(i); setPage("Place"); setPlaying(false); }} className={cn("flex w-34 items-center gap-2 rounded-lg px-2.5 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring", i === active && !playing ? "bg-white text-black" : "bg-white/8 hover:bg-white/14")}>
                  <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full text-[0.6875rem] font-semibold", i === active && !playing ? "bg-black text-white" : "bg-white/16")}>{i + 1}</span>
                  <span className="min-w-0"><span className="block truncate font-medium">{stop.name || "No name"}</span><span className={cn("block text-[0.6875rem] tabular", i === active && !playing ? "text-black/65" : "text-muted-foreground")}>{stop.hold.toFixed(1)} s</span></span>
                </button>
              </li>
            ))}
            <li className="flex shrink-0"><button type="button" onClick={() => add(makeStop({ ...stops[active], name: "", note: undefined, path: undefined, zoom: Math.max(1, stops[active].zoom - 1) }, active + 1))} className="flex items-center gap-1.5 rounded-lg px-3 text-xs text-muted-foreground outline-none hover:bg-white/8 hover:text-white focus-visible:ring-2 focus-visible:ring-ring"><Plus className="size-4" aria-hidden="true" />Another view</button></li>
          </ol>
        </section>
        <div className="flex min-h-0 flex-1 flex-col md:w-[20rem] md:flex-none md:border-l">
          <nav aria-label="Parts of the map" className="flex shrink-0 gap-px border-b p-1.5">
            {PAGES.map((name) => <button key={name} type="button" aria-current={name === page} onClick={() => setPage(name)} className={cn("h-7 flex-1 rounded-md px-2 outline-none focus-visible:ring-2 focus-visible:ring-ring", name === page ? "bg-white/12 text-white" : "text-muted-foreground hover:bg-white/6 hover:text-foreground")}>{name === "Place" ? (stops[active].name || "Place") : name}</button>)}
          </nav>
          <div key={page} className="thin-scroll @container min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            {page === "Place" ? <PlacePage key={active} stop={stops[active]} before={stops[active - 1]} index={active} count={stops.length} line={String(params.line)} opening={String(params.opening)} steepest={Number(params.relief) > 0 ? STEEPEST_OVER_MOUNTAINS : STEEPEST} onChange={(patch, field) => change(active, patch, field)} onRoad={lay} onMove={(by) => move(active, by)} onRemove={() => remove(active)} /> : null}
            {page === "Map" ? <MapPage params={params} look={look} set={set} /> : null}
            {page === "Signs" ? <SignsPage params={params} set={set} /> : null}
          </div>
        </div>
      </div>
      <div className="flex min-h-13 shrink-0 flex-wrap items-center gap-2 border-t px-4 py-2.5">
        <p className="min-w-40 flex-1 text-xs text-pretty text-muted-foreground tabular">
          {Math.abs(planned - long) < 0.2 ? `The journey takes ${long.toFixed(1)} seconds.` : <>The block is {long.toFixed(1)} seconds long, and the journey was planned for {planned.toFixed(1)}. It is {planned > long ? "hurried" : "slowed down"} to fit. <button type="button" onClick={() => fitLength(id)} className="rounded-sm text-foreground underline underline-offset-2 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-ring">Give it its time</button></>}
        </p>
        <Button variant="outline" onClick={() => setPlaying(!playing)}>{playing ? <><ArrowLeft aria-hidden="true" />Back to the map</> : <><Play aria-hidden="true" />Watch it</>}</Button>
        <Button onClick={closeStudio}>Done</Button>
      </div>
    </>
  );
}

/** The graphic by itself, drawn exactly as in the video. */
export function Played({ project, id }: { project: TimelineProject; id: string }) {
  const [stage, size] = useElementSize<HTMLDivElement>();
  const player = useRef<PlayerRef>(null);
  const alone = useMemo<TimelineProject | null>(() => {
    const block = mapBlock(project, id);
    if (!block) return null;
    const durationInFrames = block.durationInFrames;
    return { ...project, durationInFrames, aRollSegments: [{ id: "ground", startFrame: 0, durationInFrames, sourceStartFrame: 0, zoom: 1, focusX: 0.5, focusY: 0.5, still: {} }], overlays: [{ ...block, startFrame: 0 }], captions: [], transitions: [], audio: [], markers: [] };
  }, [project, id]);
  const inputProps = useMemo(() => (alone ? { project: alone } : null), [alone]);
  if (!alone || !inputProps) return null;
  const { width, height, durationInFrames, fps } = alone;
  const fit = size ? Math.min(size.width / width, size.height / height) : 0;
  return (
    <div ref={stage} className="absolute inset-0">
      {fit > 0 ? <div className="absolute top-1/2 left-1/2 -translate-1/2 overflow-hidden rounded-lg bg-black" style={{ width: Math.floor(width * fit), height: Math.floor(height * fit) }}><Player ref={player} component={MainComposition} inputProps={inputProps} durationInFrames={durationInFrames} fps={fps} compositionWidth={width} compositionHeight={height} autoPlay loop controls initiallyMuted clickToPlay style={{ width: "100%", height: "100%" }} /><Holding player={player} /></div> : null}
    </div>
  );
}

const Note = ({ children }: { children: React.ReactNode }) => <p className="text-xs text-pretty text-muted-foreground">{children}</p>;
const Heading = ({ children }: { children: React.ReactNode }) => <h3 className="pt-1.5 font-semibold text-white first:pt-0">{children}</h3>;

function PlacePage({ stop, before, index, count, line, opening, steepest, onChange, onRoad, onMove, onRemove }: { stop: MapStop; before: MapStop | undefined; index: number; count: number; line: string; opening: string; /** The most the camera can be tilted, which is less where there are mountains. */ steepest: number; onChange: (patch: Partial<MapStop>, field: string) => void; onRoad: (path: string, from: MapStop, to: MapStop) => void; onMove: (by: -1 | 1) => void; onRemove: () => void }) {
  const [road, setRoad] = useState<"car" | "foot" | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const find = async (by: "car" | "foot") => {
    if (!before) return;
    setRoad(by);
    try {
      const { path, metres, seconds } = await findRoute(before, stop, by);
      const hours = Math.floor(seconds / 3600);
      setTold(`${metres < 10_000 ? `${(metres / 1000).toFixed(1)} km` : `${Math.round(metres / 1000)} km`}, ${hours > 0 ? `${hours} h ` : ""}${Math.round((seconds % 3600) / 60)} min`);
      onRoad(path, before, stop);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The road could not be found.");
    } finally {
      setRoad(null);
    }
  };
  return (
    <>
      <TextField label="Name" value={stop.name} maxLength={80} placeholder="Shown on the map" onChange={(name) => onChange({ name }, "name")} />
      <TextField label="Second line" value={stop.note ?? ""} maxLength={120} placeholder="Optional" onChange={(note) => onChange({ note: note || undefined }, "note")} />
      <Heading>Time</Heading>
      {index > 0 || opening !== "stop" ? <SliderRow label="Gets there in" value={stop.travel ?? 2.6} min={0} max={12} step={0.1} neutral={3} scale={1} precision={1} suffix=" s" onChange={(travel) => onChange({ travel }, "travel")} /> : null}
      <SliderRow label="Stays for" value={stop.hold} min={0.2} max={15} step={0.1} neutral={2.6} scale={1} precision={1} suffix=" s" onChange={(hold) => onChange({ hold }, "hold")} />
      <Heading>Camera</Heading>
      <SliderRow label="Closeness" value={stop.zoom} min={0.5} max={18} step={0.1} neutral={11.6} scale={1} precision={1} onChange={(zoom) => onChange({ zoom }, "zoom")} />
      <SliderRow label="Tilt" value={Math.min(stop.pitch, steepest)} min={0} max={steepest} step={1} neutral={48} scale={1} suffix="°" onChange={(pitch) => onChange({ pitch }, "pitch")} />
      <SliderRow label="Looks towards" value={((stop.bearing % 360) + 540) % 360 - 180} min={-180} max={180} step={1} neutral={0} scale={1} suffix="°" onChange={(bearing) => onChange({ bearing }, "bearing")} />
      {stop.view ? <Button variant="secondary" size="sm" onClick={() => onChange({ view: undefined }, "centre")}><Locate aria-hidden="true" />Put {stop.name ? shorten(stop.name, 18) : "the place"} in the middle</Button> : null}
      {before ? (
        <>
          <Heading>The way there</Heading>
          <div className="flex flex-wrap gap-1.5">
            <Button variant="secondary" size="sm" disabled={road !== null} onClick={() => void find("car")}>{road === "car" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Car aria-hidden="true" />}By road</Button>
            <Button variant="secondary" size="sm" disabled={road !== null} onClick={() => void find("foot")}>{road === "foot" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Footprints aria-hidden="true" />}On foot</Button>
            {stop.path ? <Button variant="ghost" size="sm" onClick={() => { onChange({ path: undefined }, "path"); setTold(null); }}>Straight</Button> : null}
          </div>
          {told && stop.path ? <Note>{told} from {before.name || "the place before"}. <button type="button" onClick={() => onChange({ note: told }, "note")} className="rounded-sm text-foreground underline underline-offset-2 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-ring">Write it under the name</button></Note> : <Note>{stop.path ? (line === "ground" ? "Follows the road." : "It has a road, which shows when the line runs along the ground.") : "Goes the shortest way. A road is found for you between places that have one."}</Note>}
        </>
      ) : null}
      <div className="flex flex-wrap gap-1.5 border-t border-line pt-3">
        <Button variant="ghost" size="sm" disabled={index === 0} onClick={() => onMove(-1)}><ArrowLeft aria-hidden="true" />Earlier</Button>
        <Button variant="ghost" size="sm" disabled={index === count - 1} onClick={() => onMove(1)}>Later<ArrowRight aria-hidden="true" /></Button>
        <Button variant="ghost" size="sm" disabled={count < 2} onClick={onRemove} className="ml-auto text-destructive hover:text-destructive"><Trash2 aria-hidden="true" />Remove</Button>
      </div>
    </>
  );
}

/** A coast, a road and a park, in the colours a map would have. */
function Swatch({ look }: { look: Pick<MapLook, "base" | "accent" | "background" | "text"> }) {
  const c = groundColours(look);
  const photo = look.base === "satellite";
  return (
    <svg viewBox="0 0 96 60" preserveAspectRatio="xMidYMid slice" className="block size-full" aria-hidden="true">
      <rect width="96" height="60" fill={photo ? "#1C4A72" : c.water} />
      <path d="M0 0H96V24C84 30 78 22 66 30C54 38 60 48 44 50C28 52 22 44 0 50Z" fill={photo ? "#6E7F4B" : c.land} />
      {photo ? <path d="M0 0H60C54 14 36 12 30 24C22 38 10 30 0 36Z" fill="#B79C68" opacity="0.7" /> : null}
      <path d="M12 6C24 4 32 12 28 20C22 28 10 24 8 16Z" fill={photo ? "#41592F" : c.green} />
      {look.base === "night" ? [[14, 14], [24, 26], [40, 10], [52, 20], [66, 12], [80, 8], [34, 34], [48, 36], [72, 20]].map(([x, y]) => <circle key={x} cx={x} cy={y} r={1.7} fill="#FFD98A" />) : <><path d="M-2 40C24 34 40 30 98 4" fill="none" stroke={c.bigRoad} strokeWidth={3} /><path d="M40 -2C44 20 38 34 36 52M70 -2C68 12 70 22 66 30" fill="none" stroke={c.road} strokeWidth={1.7} /></>}
    </svg>
  );
}

interface PageProps { params: Record<string, Param>; set: (key: string, value: Param) => void }
const FIELDS = graphicDef("map_journey")!.fields;
/** A control of the graphic itself, so that it reads the same here and in the properties. */
const Own = ({ name, params, set }: PageProps & { name: string }) => <Control spec={FIELDS[name]} value={params[name]} onChange={(value) => set(name, value)} />;

function MapPage({ params, look, set }: PageProps & { look: Omit<MapLook, "areas" | "maptiler"> }) {
  const [countries, setCountries] = useState<string[]>([]);
  const { connected } = useJob("maps");
  useEffect(() => { let live = true; void loadCountries().then((all) => { if (live) setCountries(all.features.map((f) => f.properties.name).sort((a, b) => a.localeCompare(b))); }).catch(() => undefined); return () => { live = false; }; }, []);
  return (
    <>
      <div role="radiogroup" aria-label="Map" className="grid grid-cols-3 gap-1.5">
        {BASES.map(([value, name]) => (
          <button key={value} type="button" role="radio" aria-checked={params.map === value} onClick={() => set("map", value)} className="group/base min-w-0 text-left outline-none">
            <span className={cn("block aspect-[16/10] overflow-hidden rounded-md ring-1 ring-white/14 group-hover/base:ring-white/60 group-focus-visible/base:ring-2 group-focus-visible/base:ring-ring", params.map === value && "ring-2 ring-white")}><Swatch look={{ ...look, base: value }} /></span>
            <span className={cn("mt-1 block truncate text-xs", params.map === value ? "text-white" : "text-muted-foreground")}>{name}</span>
          </button>
        ))}
      </div>
      {params.map === "satellite" ? <Note>{connected ? "Free pictures from above are sharp down to the size of a town. Closer in, the drawn map takes over." : null} <button type="button" onClick={() => openJob("maps")} className="rounded-sm text-foreground underline underline-offset-2 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-ring">With a MapTiler key</button> single houses are sharp too.</Note> : null}
      <Own name="buildings" params={params} set={set} />
      <Own name="relief" params={params} set={set} />
      <Own name="names" params={params} set={set} />
      <Own name="borders" params={params} set={set} />
      <PickList label="Countries that stand out" options={countries.map((name) => ({ value: name, label: name }))} value={(params.areas as string[]).filter((a) => a.trim())} max={8} empty="None" onChange={(areas) => set("areas", areas)} />
      {(params.areas as string[]).some((a) => a.trim()) ? <><Own name="areaColor" params={params} set={set} /><Note>These shapes show borders as they are controlled on the ground. If a border is disputed, check it against the map your country asks for before you publish.</Note></> : null}
      <Own name="globe" params={params} set={set} />
      {params.globe ? <Own name="behind" params={params} set={set} /> : null}
    </>
  );
}

function SignsPage({ params, set }: PageProps) {
  return (
    <>
      <Heading>Beginning and end</Heading>
      {["opening", "ending", "drift", "low"].map((name) => <Own key={name} name={name} params={params} set={set} />)}
      <Heading>Places</Heading>
      {["title", "pins", "color"].map((name) => <Own key={name} name={name} params={params} set={set} />)}
      <Heading>Line</Heading>
      {["line", ...(params.line === "none" ? [] : ["width"]), "ride", "credit"].map((name) => <Own key={name} name={name} params={params} set={set} />)}
      <Note>The credit names the people who made the map. Their terms ask for it to stay on screen.</Note>
    </>
  );
}
