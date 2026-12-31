"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { ChevronDown, ChevronUp, Minus, Plus, RotateCcw, RotateCw } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent, type ReactNode } from "react";
import { useElementSize } from "@/hooks/use-element-size";
import { cn } from "@/lib/utils";
import { between, cameraOf, project, STEEPEST_OVER_MOUNTAINS, type MapCamera } from "@/remotion/maps/camera";
import { loadCountries, pickCountries } from "@/remotion/maps/countries";
import { mapKeys, onMapKeys } from "@/remotion/maps/keys";
import { unpackLine } from "@/remotion/maps/line";
import { creditsFor, mapStyle, type MapLook } from "@/remotion/maps/style";
import { prefersLessMotion } from "@/store/comfort-store";
import { MapView } from "@/remotion/maps/view";
import type { MapStop } from "@/types/timeline";

const same = (a: MapCamera, b: MapCamera) => Math.abs(a.lng - b.lng) < 1e-5 && Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.zoom - b.zoom) < 0.005 && Math.abs(a.pitch - b.pitch) < 0.05 && Math.abs((((a.bearing - b.bearing) % 360) + 540) % 360 - 180) < 0.05;

/** Degrees from straight down, at most. */
export const STEEPEST = 80;
/** Pixels a pin is moved before that counts as moving it. */
const LOOSE = 4;

/** A map to move with the hand. It flies to the chosen place, and tells how that place is looked at whenever someone moves it. */
export function LiveMap({ look, stops, active, areas, areaColor, line, color, onActive, onView, onPlace, children }: { look: Omit<MapLook, "areas" | "maptiler">; stops: MapStop[]; active: number; areas: string[]; areaColor: string; line: string; color: string; onActive: (index: number) => void; onView: (camera: MapCamera) => void; /** A pin was put somewhere else. The view is given for the place that is on, because the camera is not to follow it. */ onPlace: (index: number, place: { lng: number; lat: number }, view: { lng: number; lat: number } | undefined) => void; children?: ReactNode }) {
  const [measure, size] = useElementSize<HTMLDivElement>();
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<MapView | null>(null);
  /** Where the camera is, and how high the ground is at every place, which only the map knows. */
  const [seen, setSeen] = useState<{ camera: MapCamera; heights: number[] } | null>(null);
  const camera = seen?.camera ?? null;
  const [failed, setFailed] = useState(false);
  const keys = useSyncExternalStore(onMapKeys, mapKeys, mapKeys);
  const [shapes, setShapes] = useState<GeoJSON.FeatureCollection | null>(null);
  const wanted = areas.join("\n");
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    loadCountries().then((all) => { if (live) setShapes(pickCountries(all, wanted.split("\n"))); }).catch(() => undefined);
    return () => { live = false; };
  }, [wanted]);

  const { base, accent, background, text, buildings, names, borders, relief, globe } = look;
  const { maptiler } = keys;
  const style = useMemo(() => mapStyle({ base, accent, background, text, buildings, names, borders, relief, globe, ...(maptiler && { maptiler }), areas: wanted && shapes ? { shapes, color: areaColor } : null }), [base, accent, background, text, buildings, names, borders, relief, globe, maptiler, wanted, shapes, areaColor]);

  const stop = stops[active] as MapStop | undefined;
  /** What the map is told by the outside, for things that listen to the map itself. */
  const now = useRef({ stop, stops, relief, onView, style });
  useEffect(() => { now.current = { stop, stops, relief, onView, style }; });
  /** Whoever moves the map right now: someone's hand, or this component on its way to a place. */
  const byHand = useRef(false);
  /** Where a flight of this component is going, for as long as it is on its way. */
  const heading = useRef<MapCamera | null>(null);

  useEffect(() => {
    if (!box.current) return;
    const { stop: first, style: dress } = now.current;
    const start: MapCamera = first ? cameraOf(first) : { lng: 20, lat: 20, zoom: 1.6, pitch: 0, bearing: 0 };
    const made = new MapView(box.current, dress, start, { interactive: true, fadeDuration: 180, centerClampedToGround: true, dragRotate: true, touchPitch: true, pixelRatio: Math.min(2, window.devicePixelRatio) });
    view.current = made;
    made.ready.then((ready) => {
      const map = made.library;
      if (!ready || !map) return;
      const read = (): MapCamera => { const { lng, lat } = map.getCenter(); return { lng: ((lng + 540) % 360) - 180, lat, zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing(), elevation: map.getCenterElevation() }; };
      const show = () => setSeen({ camera: read(), heights: now.current.relief > 0 ? now.current.stops.map((s) => map.queryTerrainElevation([s.lng, s.lat]) ?? 0) : [] });
      show();
      map.on("move", (event) => { if (event.originalEvent) byHand.current = true; show(); });
      // Hills arrive after the ground, and lift the places with them.
      map.on("idle", () => { if (now.current.relief > 0) show(); });
      map.on("moveend", () => { heading.current = null; if (byHand.current) now.current.onView(read()); byHand.current = false; });
      made.pickOut(1, 0.45);
    }).catch(() => setFailed(true));
    return () => { made.remove(); view.current = null; };
  }, []);

  useEffect(() => { const made = view.current; made?.dress(style); void made?.ready.then(() => { made.library?.once("styledata", () => made.pickOut(1, 0.45)); made.pickOut(1, 0.45); }); }, [style]);

  // Goes to the chosen place, unless the map is there already because that is where someone has just moved it.
  const steepest = relief > 0 ? STEEPEST_OVER_MOUNTAINS : STEEPEST;
  useEffect(() => { void view.current?.ready.then(() => view.current?.library?.setMaxPitch(steepest)); }, [steepest]);
  const { lng, lat, zoom, pitch, bearing } = (stop ? { ...cameraOf(stop), pitch: Math.min(stop.pitch, steepest) } : {}) as Partial<MapCamera>;
  useEffect(() => {
    if (lng === undefined || lat === undefined || zoom === undefined || pitch === undefined || bearing === undefined) return;
    let live = true;
    void view.current?.ready.then(() => {
      const map = view.current?.library;
      if (!live || !map || byHand.current) return;
      const at = map.getCenter();
      const here: MapCamera = { lng: at.lng, lat: at.lat, zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() };
      if (same(here, { lng, lat, zoom, pitch, bearing })) return;
      const near = Math.abs(here.lng - lng) + Math.abs(here.lat - lat) < 20 / 2 ** Math.min(zoom, here.zoom);
      const target = { center: [lng, lat] as [number, number], zoom, pitch, bearing };
      if (prefersLessMotion()) return void map.jumpTo(target);
      if (near) map.easeTo({ ...target, duration: 350 });
      else map.flyTo({ ...target, duration: 1500 });
      heading.current = { lng, lat, zoom, pitch, bearing };
    });
    return () => { live = false; };
  }, [active, lng, lat, zoom, pitch, bearing]);

  const nudge = (patch: (camera: MapCamera) => Partial<MapCamera>) => {
    const map = view.current?.library;
    if (!map || !camera) return;
    // On the way to a place, what is asked for is that place a little closer, not wherever the map is passing by.
    const going = heading.current;
    const from = going ?? camera;
    map.stop();
    const next = { ...from, ...patch(from) };
    byHand.current = true;
    map.easeTo({ center: [next.lng, next.lat], zoom: next.zoom, pitch: Math.max(0, Math.min(steepest, next.pitch)), bearing: next.bearing, duration: going ? 700 : 220 });
  };

  /** Takes a pin by the hand. Until it has really been moved, this is a click on it. */
  const [held, setHeld] = useState<number | null>(null);
  const take = (event: PointerEvent<HTMLButtonElement>, index: number) => {
    const map = view.current?.library;
    if (event.button !== 0 || !map) return;
    event.preventDefault();
    const target = event.currentTarget;
    const from = { x: event.clientX, y: event.clientY };
    const box = map.getContainer().getBoundingClientRect();
    const { lng: eastward, lat: northward } = map.getCenter();
    let moved = false;
    target.setPointerCapture(event.pointerId);
    const move = (e: globalThis.PointerEvent) => {
      if (!moved && Math.hypot(e.clientX - from.x, e.clientY - from.y) < LOOSE) return;
      if (!moved) setHeld(index);
      moved = true;
      const at = map.unproject([e.clientX - box.left, e.clientY - box.top]);
      // The camera stays where it is, whichever place it is that moves.
      onPlace(index, at, index === active ? { lng: ((eastward + 540) % 360) - 180, lat: northward } : undefined);
    };
    const stop = () => { target.removeEventListener("pointermove", move); target.removeEventListener("pointerup", stop); target.removeEventListener("pointercancel", stop); setHeld(null); if (!moved) onActive(index); };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", stop);
    target.addEventListener("pointercancel", stop);
  };

  const frame = size ?? { width: 1, height: 1 };
  const ways = useMemo(() => stops.map((to, i) => { if (i === 0) return []; const from = stops[i - 1]; return line === "ground" && to.path ? unpackLine(to.path) : Array.from({ length: 41 }, (_, k) => between(from, to, k / 40)); }), [stops, line]);
  return (
    <div ref={measure} className="relative size-full overflow-hidden rounded-lg bg-black" data-live-map>
      {/* The map library sets how its own box is placed, so the size comes from the one around it. */}
      <div className="absolute inset-0"><div ref={box} className="size-full" role="application" aria-label="Map. Drag to move, scroll to go closer, drag with the right button to turn and tilt" /></div>
      {camera ? (
        <>
          <svg className="pointer-events-none absolute inset-0 size-full">
            {line === "none" ? null : ways.map((way, i) => {
              let [d, open] = ["", false];
              for (const point of way) {
                const spot = project(camera, frame, point, { globe });
                const near = spot.seen && Math.abs(spot.x) < frame.width * 4 && Math.abs(spot.y) < frame.height * 4;
                if (near) d += `${open ? "L" : "M"}${spot.x.toFixed(1)} ${spot.y.toFixed(1)}`;
                open = near;
              }
              return d ? <path key={i} d={d} fill="none" stroke={color} strokeWidth={3} strokeDasharray={line === "arc" ? "8 7" : undefined} strokeLinecap="round" opacity={0.9} /> : null;
            })}
          </svg>
          {stops.map((s, i) => {
            const spot = project(camera, frame, s, { globe, height: seen?.heights[i] ?? 0 });
            if (!spot.seen || spot.x < -20 || spot.y < -20 || spot.x > frame.width + 20 || spot.y > frame.height + 20) return null;
            return (
              <button key={i} type="button" aria-pressed={i === active} aria-label={`Place ${i + 1}, ${s.name || "without a name"}`} title={s.name} onPointerDown={(event) => take(event, i)} onClick={(event) => event.detail === 0 && onActive(i)} className={cn("absolute flex size-7 -translate-1/2 cursor-grab touch-none items-center justify-center rounded-full border-2 border-white text-xs font-semibold shadow-lg outline-none focus-visible:ring-2 focus-visible:ring-ring", i === active ? "z-10 scale-115 bg-white text-black" : "bg-black/75 text-white hover:bg-black", held === i && "z-20 scale-130 cursor-grabbing")} style={{ left: spot.x, top: spot.y }}>{i + 1}</button>
            );
          })}
        </>
      ) : null}
      {failed ? <p className="absolute inset-0 flex items-center justify-center p-8 text-center text-pretty text-muted-foreground">The map could not be drawn. It needs the graphics card of this computer and a connection.</p> : null}
      <div className="absolute right-2.5 bottom-7 flex flex-col gap-1.5" role="group" aria-label="Move the camera">
        <Pad><PadButton label="Closer" onClick={() => nudge((c) => ({ zoom: c.zoom + 0.6 }))}><Plus /></PadButton><PadButton label="Further away" onClick={() => nudge((c) => ({ zoom: c.zoom - 0.6 }))}><Minus /></PadButton></Pad>
        <Pad><PadButton label="Look from the side" onClick={() => nudge((c) => ({ pitch: c.pitch + 10 }))}><ChevronUp /></PadButton><PadButton label="Look from above" onClick={() => nudge((c) => ({ pitch: c.pitch - 10 }))}><ChevronDown /></PadButton></Pad>
        <Pad><PadButton label="Turn left" onClick={() => nudge((c) => ({ bearing: c.bearing - 15 }))}><RotateCcw /></PadButton><PadButton label="Turn right" onClick={() => nudge((c) => ({ bearing: c.bearing + 15 }))}><RotateCw /></PadButton></Pad>
      </div>
      <p className="pointer-events-none absolute right-2.5 bottom-1.5 text-[0.625rem] text-white [text-shadow:0_1px_3px_#000,0_0_2px_#000]">{creditsFor({ base, relief, maptiler })}</p>
      {children}
    </div>
  );
}
const Pad = ({ children }: { children: ReactNode }) => <span className="flex flex-col overflow-hidden rounded-lg bg-[#101012]/88 shadow-lg ring-1 ring-white/14 backdrop-blur">{children}</span>;
const PadButton = ({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) => <button type="button" aria-label={label} title={label} onClick={onClick} className="flex size-8 items-center justify-center text-foreground outline-none hover:bg-white/12 hover:text-white focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&>svg]:size-4">{children}</button>;
