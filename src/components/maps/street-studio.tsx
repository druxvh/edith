"use client";

import { ArrowLeft, ImagePlus, Loader2, Play, Ruler } from "lucide-react";
import { useMemo, useRef, useState, type PointerEvent } from "react";
import { toast } from "sonner";
import { Segmented } from "@/components/bench/fields";
import { closeStudio, mapBlock, setMap } from "@/components/maps/actions";
import { Played } from "@/components/maps/map-studio";
import { PlaceSearch } from "@/components/maps/place-search";
import { FilePicker } from "@/components/properties/content-form";
import { Control } from "@/components/properties/motion-form";
import { PICTURE_FILES } from "@/components/properties/picture-list";
import { openJob } from "@/components/settings/models-page";
import { Button } from "@/components/ui/button";
import { useElementSize } from "@/hooks/use-element-size";
import { findStreetPhotos, takeStreetPhoto } from "@/lib/client/api";
import { leanOfPhoto } from "@/lib/client/level";
import { wayTowards } from "@/lib/map/level";
import { cn } from "@/lib/utils";
import { graphicDef, graphicParams } from "@/remotion/graphics";
import { tone } from "@/remotion/graphics/kit";
import { Panorama } from "@/remotion/maps/Panorama";
import { isLight, plainHex } from "@/remotion/maps/style";
import { themeOf } from "@/remotion/theme-of";
import { useProjectStore } from "@/store/project-store";
import { hasKey, keyFor } from "@/store/settings-store";
import type { Place, StreetPhoto } from "@/types/map";
import type { Param } from "@/types/timeline";

const FIELDS = graphicDef("look_around")!.fields;
const ENDS = { start: { turn: "turn", tilt: "tilt", zoom: "zoom" }, end: { turn: "endTurn", tilt: "endTilt", zoom: "endZoom" } } as const;
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** Chooses a 360° photo and turns the head in it: where the view begins, and where it ends. */
export function StreetStudio({ id }: { id: string }) {
  const block = useProjectStore((state) => mapBlock(state.project, id))!;
  const project = useProjectStore((state) => state.project)!;
  const params = useMemo(() => graphicParams("look_around", block.props.params), [block.props.params]);
  const [end, setEnd] = useState<keyof typeof ENDS>("start");
  const [playing, setPlaying] = useState(false);
  const [near, setNear] = useState<{ place: Place; photos: StreetPhoto[] | null; error?: string } | null>(null);
  const [taking, setTaking] = useState<string | null>(null);
  const [measure, size] = useElementSize<HTMLDivElement>();
  const search = useRef<AbortController | null>(null);
  const palette = useMemo(() => themeOf(project).palette, [project]);
  const paint = plainHex(tone(palette, String(params.color)), "#FF7A3D");
  const set = (key: string, value: Param) => setMap(id, { [key]: value }, { field: key, label: "Changed the 360° view" });

  const keys = ENDS[end];
  const gaze = { turn: Number(params[keys.turn]), tilt: Number(params[keys.tilt]), fov: Number(params[keys.zoom]), planet: 0, lean: Number(params.lean), nod: Number(params.nod) };
  const look = (next: { turn?: number; tilt?: number; fov?: number }) => setMap(id, {
    ...(next.turn !== undefined && { [keys.turn]: Math.round(end === "start" ? ((next.turn % 360) + 540) % 360 - 180 : clamp(next.turn, -540, 540)) }),
    ...(next.tilt !== undefined && { [keys.tilt]: Math.round(clamp(next.tilt, -80, 80)) }),
    ...(next.fov !== undefined && { [keys.zoom]: Math.round(clamp(next.fov, 25, 120)) }),
  }, { field: `look:${end}`, label: end === "start" ? "Set where the view begins" : "Set where the view ends" });

  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !size) return;
    const target = event.currentTarget;
    const from = { x: event.clientX, y: event.clientY, ...gaze };
    // The photo follows the hand: a picture's height is as many degrees as are seen.
    const degrees = gaze.fov / size.height;
    target.setPointerCapture(event.pointerId);
    const move = (e: globalThis.PointerEvent) => look({ turn: from.turn - (e.clientX - from.x) * degrees, tilt: from.tilt + (e.clientY - from.y) * degrees });
    const stop = () => { target.removeEventListener("pointermove", move); target.removeEventListener("pointerup", stop); target.removeEventListener("pointercancel", stop); };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", stop);
    target.addEventListener("pointercancel", stop);
  };

  const find = async (place: Place) => {
    search.current?.abort();
    const controller = new AbortController();
    search.current = controller;
    setNear({ place, photos: null });
    try {
      const { photos, problem } = await findStreetPhotos({ lng: place.lng, lat: place.lat, ...(keyFor("mapillary") && { mapillary: keyFor("mapillary") }) }, controller.signal);
      setNear({ place, photos, ...(problem && photos.length === 0 && { error: problem }) });
    } catch (error) {
      if (!controller.signal.aborted) setNear({ place, photos: [], error: error instanceof Error ? error.message : "The search did not work." });
    }
  };
  /** Cameras are seldom held straight. What can be seen to stand upright in the photo says by how much. */
  const [levelled, setLevelled] = useState<string | null>(null);
  const [levelling, setLevelling] = useState(false);
  const level = async (src: string, field: string) => {
    setLevelling(true);
    setLevelled(null);
    try {
      const found = await leanOfPhoto(src);
      if (String(mapBlock(useProjectStore.getState().project, id)?.props.params.photo) !== src) return;
      if (!found) return setLevelled("Nothing in this photo says which way is up. Move the sliders until it stands straight.");
      setMap(id, { lean: found.lean, nod: found.nod }, { field, label: "Levelled the 360° photo" });
      setLevelled(found.lean === 0 && found.nod === 0 ? "This photo is straight already." : `Straightened by ${Math.round(Math.hypot(found.lean, found.nod))}°.`);
    } catch {
      setLevelled("The photo could not be read.");
    } finally {
      setLevelling(false);
    }
  };
  const take = async (photo: StreetPhoto) => {
    if (!near) return;
    setTaking(photo.id);
    try {
      const { src, credit, facing } = await takeStreetPhoto({ source: photo.source, id: photo.id, ...(photo.source === "mapillary" && keyFor("mapillary") && { mapillary: keyFor("mapillary") }) });
      // It ends looking at what was searched for, if the photo knows which way it faces.
      const towards = ((wayTowards(photo, near.place) - facing + 540) % 360) - 180;
      setMap(id, { photo: src, credit, covers: 360, lean: 0, nod: 0, north: Math.round(facing) % 360, turn: Math.round(((towards - 70 + 540) % 360) - 180), endTurn: Math.round((((towards - 70 + 540) % 360) - 180) + 70), title: near.place.name, note: near.place.detail.split(", ").slice(0, 2).join(", ") }, { field: `photo:${photo.id}`, label: "Chose a street photo" });
      setPlaying(false);
      void level(src, `photo:${photo.id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That photo could not be fetched.");
    } finally {
      setTaking(null);
    }
  };

  const aspect = project.width / project.height;
  const frame = size ? (size.width / size.height > aspect ? { width: size.height * aspect, height: size.height } : { width: size.width, height: size.width / aspect }) : null;
  const ground = plainHex(palette.background, "#101216");
  return (
    <>
      <div className="flex min-h-0 flex-1 max-md:flex-col">
        <section aria-label="The view" className="flex min-h-0 min-w-0 flex-col gap-2 bg-black/35 p-2.5 max-md:h-[48%] max-md:shrink-0 md:flex-1">
          <div className="relative min-h-0 flex-1">
            {playing ? <Played project={project} id={id} /> : (
              <div ref={measure} className="absolute inset-0 flex items-center justify-center">
                {frame ? (
                  <div
                    role="application"
                    tabIndex={0}
                    aria-label="The photo. Drag to look around, scroll to change how much is seen, or use the arrow keys"
                    onPointerDown={drag}
                    onWheel={(event) => look({ fov: gaze.fov + event.deltaY * 0.06 })}
                    onKeyDown={(event) => { const [x, y] = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[event.key] ?? [0, 0]; if (x || y) { event.preventDefault(); event.stopPropagation(); look({ turn: gaze.turn + x, tilt: gaze.tilt + y }); } }}
                    className="relative cursor-grab touch-none overflow-hidden rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
                    style={{ width: Math.floor(frame.width), height: Math.floor(frame.height) }}
                  >
                    <Panorama src={String(params.photo)} gaze={gaze} covers={Number(params.covers)} size={{ width: Math.floor(frame.width), height: Math.floor(frame.height) }} colors={isLight(ground) ? ["#2A2D35", "#5C7FA8", paint] : ["#0B0D13", "#24324E", paint]} />
                    {params.photo ? null : <p className="pointer-events-none absolute inset-x-0 bottom-14 text-center text-white [text-shadow:0_1px_6px_#000]">This town stands in until you choose a photo</p>}
                  </div>
                ) : null}
                <Segmented label="Which end of the shot" className="absolute bottom-2.5 left-1/2 w-60 -translate-x-1/2 bg-black/80" value={end} onChange={setEnd} options={[{ value: "start", label: "Begins looking here" }, { value: "end", label: "Ends here" }]} />
              </div>
            )}
          </div>
        </section>
        <div className="thin-scroll @container min-h-0 flex-1 space-y-3 overflow-y-auto p-4 md:w-[20rem] md:flex-none md:border-l">
          <h3 className="font-semibold text-white">Photo</h3>
          <div className="flex items-center gap-2"><ImagePlus className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /><FilePicker accept={PICTURE_FILES} label="360° photo" hasFile={Boolean(params.photo)} onPicked={(src) => { setMap(id, { photo: src, credit: "", lean: 0, nod: 0, north: 0 }, { field: "photo", label: "Chose a 360° photo" }); void level(src, "photo"); }} onRemove={() => setMap(id, { photo: "", credit: "" }, { field: "photo", label: "Took the 360° photo out" })} /></div>
          <p className="text-xs text-pretty text-muted-foreground">Your own from a 360° camera or a phone, twice as wide as it is tall. Or find one that someone has taken on the street:</p>
          <PlaceSearch placeholder="A street, a square, a building" onPick={(place) => void find(place)} />
          {near ? (
            <div aria-live="polite">
              <p className="mb-1.5 text-xs text-muted-foreground">{near.photos === null ? <span className="flex items-center gap-2"><Loader2 className="size-3.5 animate-spin" aria-hidden="true" />Looking near {near.place.name}</span> : near.photos.length === 0 ? (near.error ?? <>Nobody has shared a 360° photo near {near.place.name} yet.{hasKey("mapillary") ? "" : <> There are more with a free Mapillary key. <button type="button" onClick={() => openJob("maps")} className="rounded-sm text-foreground underline underline-offset-2 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-ring">Add one</button></>}</>) : `${near.photos.length} near ${near.place.name}`}</p>
              <ul className="grid grid-cols-2 gap-1.5">
                {near.photos?.map((photo) => (
                  <li key={photo.id}>
                    <button type="button" disabled={taking !== null} onClick={() => void take(photo)} className="group/photo relative block w-full overflow-hidden rounded-md text-left ring-1 ring-white/12 outline-none hover:ring-white/60 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60">
                      {/* eslint-disable-next-line @next/next/no-img-element -- a small picture from the photo service, shown while choosing */}
                      <img src={photo.thumb} alt={`360° photo by ${photo.by}`} loading="lazy" className="aspect-[2/1] w-full object-cover" />
                      <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/85 to-transparent px-1.5 pt-4 pb-1 text-[0.625rem] text-white">{photo.away} m{photo.year ? `, ${photo.year}` : ""}</span>
                      {taking === photo.id ? <span className="absolute inset-0 flex items-center justify-center bg-black/60"><Loader2 className="size-5 animate-spin" aria-hidden="true" /></span> : null}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <h3 className="pt-1.5 font-semibold text-white">View</h3>
          {["planet", keys.turn, keys.tilt, keys.zoom, "covers"].map((name) => <Control key={name} spec={FIELDS[name]} value={params[name]} onChange={(value) => set(name, value)} />)}
          {params.photo ? (
            <>
              <h3 className="pt-1.5 font-semibold text-white">Level</h3>
              {["lean", "nod"].map((name) => <Control key={name} spec={FIELDS[name]} value={params[name]} onChange={(value) => set(name, value)} />)}
              <div className="flex items-center gap-2.5">
                <Button variant="secondary" size="sm" disabled={levelling} onClick={() => void level(String(params.photo), "level")}>{levelling ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Ruler aria-hidden="true" />}Straighten</Button>
                <p role="status" className="min-w-0 flex-1 text-xs text-pretty text-muted-foreground">{levelled}</p>
              </div>
            </>
          ) : null}
          <h3 className="pt-1.5 font-semibold text-white">Words</h3>
          {["title", "note", "credit", "compass", "north", "color"].map((name) => <Control key={name} spec={FIELDS[name]} value={params[name]} onChange={(value) => set(name, value)} />)}
          <p className={cn("text-xs text-pretty text-muted-foreground")}>The credit of a shared photo is part of its licence, so leave it where it is.</p>
        </div>
      </div>
      <div className="flex min-h-13 shrink-0 flex-wrap items-center justify-end gap-2 border-t px-4 py-2.5">
        <Button variant="outline" onClick={() => setPlaying(!playing)}>{playing ? <><ArrowLeft aria-hidden="true" />Back to the photo</> : <><Play aria-hidden="true" />Watch it</>}</Button>
        <Button onClick={closeStudio}>Done</Button>
      </div>
    </>
  );
}
