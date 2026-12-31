import { Plane, Bike, Car, Footprints, Ship, TrainFront, type LucideIcon } from "lucide-react";
import { useMemo, type CSSProperties, type ReactNode } from "react";
import { ease } from "../../lib/edl/animate";
import type { MapStop } from "../../types/timeline";
import { angleBetween, between, earthRadius, journeyAt, project, STEEPEST_OVER_MOUNTAINS, type Ending, type JourneyPlan, type MapCamera, type Opening, type Size } from "../maps/camera";
import { useHeights } from "../maps/heights";
import { evenly, unpackLine, type Point } from "../maps/line";
import { Panorama } from "../maps/Panorama";
import { RealMap } from "../maps/RealMap";
import { BASES, BORDERS, coloursFor, creditsFor, groundColours, isLight, plainHex, type MapBase } from "../maps/style";
import { mapKeys } from "../maps/keys";
import { define, field, type Offers } from "./define";
import { alpha, clamp01, hash, inkOn, tone, useGraphic, useSurface } from "./kit";

/** Journeys over a real map: from space down to a street, along a road or across an ocean. */

const HOME: MapStop[] = [
  { name: "Mumbai", note: "Where it begins", lng: 72.8347, lat: 18.9322, zoom: 12.4, pitch: 48, bearing: 18, hold: 2.6, travel: 3.4 },
  { name: "Dubai", note: "Across the Arabian Sea", lng: 55.2744, lat: 25.1972, zoom: 12.8, pitch: 52, bearing: -24, hold: 2.8, travel: 3.2 },
];

/** Points drawn for one way between two places. */
const STEPS = 80;
/** Pieces of a way along the ground between which its height is looked up. */
const PROBES = 24;

/** The way from the stop before to this one, in even steps. */
function wayTo(stops: MapStop[], index: number, onRoad: boolean): Point[] {
  const [a, b] = [stops[index - 1], stops[index]];
  if (onRoad && b.path) { const road = unpackLine(b.path); if (road.length > 1) return evenly([a, ...road, b], STEPS * 2); }
  return Array.from({ length: STEPS + 1 }, (_, i) => between(a, b, i / STEPS));
}

interface Drawn { d: string; shadow: string; /** Where it has got to, and which way it is heading in the picture. */ head: { x: number; y: number; angle: number; seen: boolean } | null }
/** A way as it is seen, up to a share of its length. Lines in an arc rise from the ground and come down again. */
function drawWay(way: Point[], share: number, camera: MapCamera, size: Size, { arc, globe, ground }: { arc: boolean; globe: boolean; /** Height of the ground in metres, by the share of the way. */ ground: (along: number) => number }): Drawn {
  if (share <= 0 || way.length < 2) return { d: "", shadow: "", head: null };
  const angle = angleBetween(way[0], way.at(-1)!);
  const radius = earthRadius(camera);
  const top = arc ? Math.min(angle * 0.22, 0.3) * radius : 0;
  const last = (way.length - 1) * Math.min(1, share);
  const at = (k: number) => {
    const i = Math.min(way.length - 2, Math.floor(k));
    const t = k - i;
    const place = { lng: way[i].lng + turnedLng(way[i + 1].lng - way[i].lng) * t, lat: way[i].lat + (way[i + 1].lat - way[i].lat) * t };
    const along = k / (way.length - 1);
    return { place, rise: top * 4 * along * (1 - along), height: ground(along) };
  };
  const line = (lifted: boolean) => {
    let [d, open] = ["", false];
    for (let k = 0; ; k = Math.min(last, Math.floor(k) + 1)) {
      const { place, rise, height } = at(k);
      const spot = project(camera, size, place, { globe, rise: lifted ? rise : 0, height });
      const near = spot.seen && Math.abs(spot.x - size.width / 2) < size.width * 2.5 && Math.abs(spot.y - size.height / 2) < size.height * 2.5;
      if (near) d += `${open ? "L" : "M"}${spot.x.toFixed(1)} ${spot.y.toFixed(1)}`;
      open = near;
      if (k >= last) break;
    }
    return d;
  };
  const [tip, behind] = [at(last), at(Math.max(0, last - 0.6))];
  const [p, q] = [project(camera, size, tip.place, { globe, rise: tip.rise, height: tip.height }), project(camera, size, behind.place, { globe, rise: behind.rise, height: behind.height })];
  return { d: line(true), shadow: arc ? line(false) : "", head: { x: p.x, y: p.y, seen: p.seen, angle: (Math.atan2(p.y - q.y, p.x - q.x) * 180) / Math.PI } };
}
const turnedLng = (d: number) => d - Math.round(d / 360) * 360;

const RIDES = [["none", "Nothing"], ["plane", "Plane"], ["car", "Car"], ["train", "Train"], ["ship", "Ship"], ["bike", "Bicycle"], ["walk", "On foot"]] as const;
const RIDE_ICONS: Record<string, LucideIcon> = { car: Car, train: TrainFront, ship: Ship, bike: Bike, walk: Footprints, plane: Plane };
/** An airliner from above, pointing to the right, 100 long. */
const AIRLINER = "M50 0C50 3 44 5.4 37 5.4L15 5.4L-9 38L-18 38L-7 5.4L-30 5.4L-38 16L-45 16L-40 0L-45 -16L-38 -16L-30 -5.4L-7 -5.4L-18 -38L-9 -38L15 -5.4L37 -5.4C44 -5.4 50 -3 50 0Z";

/** Stars that do not twinkle, because each one is where it is on every frame. */
function Stars({ turn, strength }: { turn: number; strength: number }) {
  if (strength <= 0) return null;
  const layers = ["", "", ""];
  for (let i = 0; i < 320; i++) {
    const depth = i % 3;
    const x = (((hash(i * 3 + 1) * 1000 - turn * (1.1 + depth * 0.7)) % 1000) + 1000) % 1000;
    layers[depth] += `M${x.toFixed(1)} ${(hash(i * 3 + 2) * 1000).toFixed(1)}h0`;
  }
  return (
    <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: strength }}>
      {layers.map((d, i) => <path key={i} d={d} fill="none" stroke={i === 2 ? "#FFF3DC" : "#DCE8FF"} strokeWidth={[1.4, 2, 3.1][i]} strokeLinecap="round" vectorEffect="non-scaling-stroke" opacity={[0.42, 0.65, 0.95][i]} />)}
    </svg>
  );
}

/** The round Earth in the picture, for its glow and its shading. Null once the camera is too close to see that it is round. */
function discOf(camera: MapCamera, size: Size): { x: number; y: number; r: number; strength: number } | null {
  const strength = 1 - ease("smooth", (camera.zoom - 3.4) / 2);
  if (strength <= 0) return null;
  const radius = earthRadius(camera);
  const far = (0.5 * size.height) / Math.tan((36.86989764584402 * Math.PI) / 360);
  const pitch = (camera.pitch * Math.PI) / 180;
  const [down, away] = [-radius * Math.sin(pitch), far + radius * Math.cos(pitch)];
  const eye = Math.hypot(down, away);
  return { x: size.width / 2, y: size.height / 2 - (down * far) / away, r: (far * radius) / Math.sqrt(Math.max(1, eye * eye - radius * radius)), strength };
}

const JOURNEY = {
  stops: field.stops("Places", HOME, 12),
  map: field.choice("Map", "satellite", BASES),
  opening: field.choice("Begins", "space", [["space", "In space"], ["slow", "Just above the first place"], ["stop", "At the first place"]]),
  ending: field.choice("Ends", "stay", [["stay", "At the last place"], ["whole", "With the whole way in view"], ["space", "Back in space"]]),
  low: field.toggle("Stays low between places", false),
  drift: field.number("Turns while it stays", 3, -20, 20, 0.5, "°/s"),
  title: field.choice("Title", "large", [["none", "None"], ["large", "Large"], ["card", "Card"]]),
  pins: field.choice("Places are marked with", "label", [["none", "Nothing"], ["label", "A name card"], ["dot", "A dot and a name"], ["pin", "A pin"]]),
  line: field.choice("Line between them", "arc", [["none", "None"], ["arc", "In an arc"], ["ground", "Along the ground"]]),
  width: field.number("Line width", 7, 2, 24, 0.5),
  ride: field.choice("Travels along it", "none", RIDES),
  color: field.color("Line and places", "accent"),
  areas: field.list("Countries that stand out", [], 8, "Country"),
  areaColor: field.color("Their colour", "accent"),
  names: field.choice("Names on the map", "none", [["none", "None"], ["english", "English"], ["local", "Local"]]),
  borders: field.choice("Borders", "all", BORDERS),
  buildings: field.toggle("Buildings in 3D", true),
  relief: field.number("Mountains", 0, 0, 3, 0.1, "×"),
  globe: field.toggle("Round Earth", true),
  behind: field.choice("Behind the Earth", "stars", [["stars", "Stars"], ["plain", "Nothing"], ["video", "The video"]]),
  credit: field.choice("Map credit", "right", [["right", "Right"], ["left", "Left"]]),
};

export const mapJourney = define({
  name: "Map journey",
  category: "Maps",
  seconds: 12,
  layout: "fill",
  fields: JOURNEY,
  Component: ({ stops, map, opening, ending, low, drift, title, pins, line, width, ride, color, areas, areaColor, names, borders, buildings, relief, globe, behind, credit }) => {
    const { seconds, length, exit, u, palette, ramp, width: w, height: h, heading, body, portrait, textIn } = useGraphic();
    const surface = useSurface();
    const size = useMemo(() => ({ width: w, height: h }), [w, h]);
    const base = map as MapBase;
    const { accent: paint, background: ground, text: ink } = coloursFor(palette, tone(palette, color));
    const areaPaint = plainHex(tone(palette, areaColor), "#FF7A3D");
    const ways = useMemo(() => stops.map((_, i) => (i === 0 ? [] : wayTo(stops, i, line === "ground"))), [stops, line]);
    const plan = useMemo<JourneyPlan>(() => ({ stops, opening: opening as Opening, ending: ending as Ending, drift, size, low, globe, tilted: line === "arc", roads: line === "ground" ? ways : undefined }), [stops, opening, ending, drift, size, low, globe, line, ways]);
    const share = clamp01(seconds / Math.max(0.1, length));
    const moment = journeyAt(plan, share, seconds);
    const { toward, since } = moment;
    // A line in the air only needs the height of its ends. One along the ground goes up and down with it.
    const probes = useMemo(() => (line === "ground" && relief > 0 ? ways.flatMap((way) => (way.length < 2 ? [] : Array.from({ length: PROBES - 1 }, (_, k) => way[Math.round(((k + 1) / PROBES) * (way.length - 1))]))) : []), [ways, line, relief]);
    const places = useMemo(() => [...stops, ...probes], [stops, probes]);
    const heights = useHeights(places, relief > 0);
    const groundOf = (i: number) => (along: number): number => {
      const [a, b] = [heights[i - 1] ?? 0, heights[i] ?? 0];
      if (relief === 0 || probes.length === 0) return (a + (b - a) * along) * relief;
      const first = stops.length + (i - 1) * (PROBES - 1);
      const heightAt = (k: number) => (k === 0 ? a : k === PROBES ? b : (heights[first + k - 1] ?? 0));
      const k = Math.min(PROBES - 1, Math.floor(along * PROBES));
      return (heightAt(k) + (heightAt(k + 1) - heightAt(k)) * (along * PROBES - k)) * relief;
    };
    const [last, next] = [heights[Math.max(0, moment.stop)] ?? 0, heights[Math.min(stops.length - 1, toward?.index ?? moment.stop)] ?? 0];
    // Far away the ground is flat enough. Closer in, the camera looks at the mountain and not at the sea below it.
    const elevation = relief > 0 ? (last + (next - last) * (toward?.way ?? 1)) * relief * ease("smooth", (moment.camera.zoom - 6) / 3) : 0;
    const camera: MapCamera = { ...moment.camera, elevation, ...(relief > 0 && { pitch: Math.min(moment.camera.pitch, STEEPEST_OVER_MOUNTAINS) }) };

    const colours = groundColours({ base, accent: paint, background: ground, text: ink });
    const photo = base === "satellite" || base === "night";
    /** What is written straight on the map has to be read on whatever is under it. */
    const pen = photo ? "#FFFFFF" : textIn(colours.ink);
    const shade = photo || colours.dark ? `0 ${u(2)}px ${u(5)}px rgba(0,0,0,0.55), 0 ${u(6)}px ${u(34)}px rgba(0,0,0,0.6)` : `0 0 ${u(10)}px ${colours.halo}`;
    const veil = (share: number) => alpha(photo ? "#04080E" : colours.dark ? "#000000" : colours.halo, photo || colours.dark ? share : Math.min(1, share * 1.3));
    const glow = base === "night" ? "#5672E8" : paint;
    const disc = globe ? discOf(camera, size) : null;
    const space = photo ? "#04060B" : base === "brand" ? (isLight(ground) ? colours.ice : "#05070B") : colours.dark ? "#07080B" : colours.halo;
    const stars = behind === "stars" && disc ? disc.strength * (isLight(space) ? 0 : 1) : 0;

    /** When each place comes up, in seconds. Null while it lies ahead. */
    const arrived = stops.map((_, i) => (since[i] !== null ? since[i]! + 0.35 : toward?.index === i && toward.share > 0.86 ? (toward.share - 0.86) * 2.5 : null));
    const spots = stops.map((s, i) => project(camera, size, s, { globe, height: heights[i] * relief }));
    const drawnTo = (i: number) => (i <= moment.stop ? 1 : toward?.index === i ? toward.way : 0);
    const lines = line === "none" ? [] : stops.map((_, i) => (i === 0 ? null : drawWay(ways[i], drawnTo(i), camera, size, { arc: line === "arc", globe, ground: groundOf(i) })));
    const riding = ride !== "none" && toward && toward.index > 0 && toward.index < stops.length ? (lines[toward.index]?.head ?? drawWay(ways[toward.index], toward.way, camera, size, { arc: false, globe, ground: groundOf(toward.index) }).head) : null;

    /** The place the title is about: the one the camera stays at, or is just leaving. */
    const about = toward === null || toward.share < 0.16 ? moment.stop : toward.share > 0.9 && toward.index < stops.length ? toward.index : -1;
    const wrapsUp = ending !== "stay" && since.at(-1) !== null && toward === null && about === stops.length - 1 && camera.zoom < stops.at(-1)!.zoom - 1;
    const told = wrapsUp ? undefined : stops[about];

    return (
      <div style={{ position: "absolute", inset: 0, overflow: "hidden", background: behind === "video" && globe ? undefined : space, opacity: ramp(0, 0.35) * (1 - exit), color: pen }}>
        <Stars turn={moment.turn} strength={stars} />
        {disc && base !== "satellite" ? <span style={{ position: "absolute", left: disc.x - disc.r * 1.6, top: disc.y - disc.r * 1.6, width: disc.r * 3.2, height: disc.r * 3.2, opacity: disc.strength, background: `radial-gradient(closest-side, ${alpha(glow, colours.dark ? 0.6 : 0.42)} 61%, ${alpha(glow, colours.dark ? 0.26 : 0.18)} 68%, ${alpha(glow, 0.06)} 82%, transparent 100%)` }} /> : null}
        <RealMap look={{ base, accent: paint, background: ground, text: ink, buildings, names, borders, relief, globe }} camera={camera} areas={areas.filter((a) => a.trim())} areaColor={areaPaint} strength={ease("smooth", (seconds - 0.5) / 0.9)} journey={plan} at={seconds} length={length} />
        {disc ? <span style={{ position: "absolute", left: disc.x - disc.r, top: disc.y - disc.r, width: disc.r * 2, height: disc.r * 2, borderRadius: "50%", opacity: disc.strength, background: `radial-gradient(circle at 34% 28%, rgba(255,255,255,${photo ? 0.1 : 0.2}), transparent 46%), radial-gradient(circle at 38% 34%, transparent 52%, rgba(2,6,16,${photo ? 0.5 : colours.dark ? 0.55 : 0.2}) 100%)` }} /> : null}

        <svg width={w} height={h} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
          {lines.map((way, i) => (way && way.d ? (
            <g key={i} fill="none" strokeLinecap="round" strokeLinejoin="round">
              {way.shadow ? <path d={way.shadow} stroke="rgba(0,0,0,0.32)" strokeWidth={u(width * 0.8)} /> : null}
              <path d={way.d} stroke={alpha(paint, 0.24)} strokeWidth={u(width * 3)} />
              <path d={way.d} stroke={photo || colours.dark ? "rgba(0,0,0,0.35)" : colours.halo} strokeWidth={u(width * 1.7)} />
              <path d={way.d} stroke={paint} strokeWidth={u(width)} />
            </g>
          ) : null))}
          {riding?.seen ? <Rider kind={ride} head={riding} paint={paint} ink={inkOn(palette, color)} u={u} show={ease("back", ((toward?.share ?? 0) - 0.05) / 0.1) * (1 - ease("smooth", ((toward?.share ?? 0) - 0.93) / 0.06))} /> : null}
        </svg>

        {pins === "none" ? null : stops.map((stop, i) => {
          const at = arrived[i];
          const spot = spots[i];
          if (at === null || !spot.seen || spot.x < -200 || spot.y < -200 || spot.x > w + 200 || spot.y > h + 200) return null;
          const quiet = title !== "none" && about === i;
          return <PlaceMark key={i} kind={pins} stop={stop} spot={spot} at={at} quiet={quiet} paint={paint} onPaint={inkOn(palette, color)} pen={pen} shade={shade} surface={surface} u={u} heading={heading} body={body} mutedText={palette.mutedText} cardInk={textIn(palette.text)} pulse={seconds} />;
        })}

        {title === "large" && told ? <span style={{ position: "absolute", inset: 0, background: portrait ? `linear-gradient(180deg, ${veil(0.66)}, ${veil(0.24)} 26%, transparent 42%)` : `radial-gradient(ellipse 74% 82% at 0% 92%, ${veil(0.7)}, ${veil(0.34)} 46%, transparent 76%)`, opacity: ease("smooth", (arrived[about] ?? 0) / 0.8) * (1 - clamp01(toward && toward.index !== about ? toward.share / 0.16 : 0)) }} /> : null}
        {title !== "none" && told ? <Title key={about} kind={title} stop={told} index={about} count={stops.length} at={arrived[about] ?? 0} leaving={toward && toward.index !== about ? toward.share / 0.16 : 0} paint={paint} pen={pen} shade={shade} surface={surface} portrait={portrait} width={w} u={u} heading={heading} body={body} cardInk={textIn(palette.text)} mutedText={palette.mutedText} /> : null}
        <p style={{ ...body, position: "absolute", bottom: u(14), [credit]: u(20), margin: 0, fontSize: u(portrait ? 17 : 15), lineHeight: 1.2, color: photo || colours.dark ? "rgba(255,255,255,0.85)" : colours.ink, textShadow: photo || colours.dark ? `0 ${u(1)}px ${u(4)}px rgba(0,0,0,0.9)` : `0 0 ${u(6)}px ${colours.halo}`, opacity: 0.9 }}>{creditsFor({ base, relief, ...mapKeys() })}</p>
      </div>
    );
  },
});

type Unit = (px: number) => number;

function Rider({ kind, head, paint, ink, u, show }: { kind: string; head: { x: number; y: number; angle: number }; paint: string; ink: string; u: Unit; show: number }) {
  if (show <= 0.01) return null;
  if (kind === "plane") {
    return (
      <g transform={`translate(${head.x.toFixed(1)} ${head.y.toFixed(1)}) rotate(${head.angle.toFixed(2)}) scale(${(u(1.12) * show).toFixed(4)})`}>
        <path d={AIRLINER} fill="rgba(0,0,0,0.42)" transform={`rotate(${(-head.angle).toFixed(2)}) translate(5 13) rotate(${head.angle.toFixed(2)})`} />
        <path d={AIRLINER} fill="#FFFFFF" stroke="rgba(0,0,0,0.25)" strokeWidth={1.4} />
        <path d="M44 0C44 1.6 40 2.6 36 2.6L-34 2.6L-34 -2.6L36 -2.6C40 -2.6 44 -1.6 44 0Z" fill={paint} />
      </g>
    );
  }
  const Icon = RIDE_ICONS[kind] ?? Car;
  const r = u(34) * show;
  return (
    <g transform={`translate(${head.x.toFixed(1)} ${head.y.toFixed(1)})`}>
      <circle r={r * 1.12} cy={r * 0.12} fill="rgba(0,0,0,0.3)" />
      <circle r={r} fill={paint} stroke="#FFFFFF" strokeWidth={r * 0.12} />
      <Icon x={-r * 0.58} y={-r * 0.58} width={r * 1.16} height={r * 1.16} color={ink} strokeWidth={2.2} />
    </g>
  );
}

interface MarkProps { kind: string; stop: MapStop; spot: { x: number; y: number }; at: number; quiet: boolean; paint: string; onPaint: string; pen: string; shade: string; surface: CSSProperties; u: Unit; heading: CSSProperties; body: CSSProperties; mutedText: string; cardInk: string; pulse: number }
/** One place on the map. While its name stands large beside it, only the spot itself is marked. */
function PlaceMark({ kind, stop, spot, at, quiet, paint, onPaint, pen, shade, surface, u, heading, body, mutedText, cardInk, pulse }: MarkProps) {
  const grown = ease("back", at / 0.5);
  const beat = (pulse * 0.55) % 1;
  const origin: CSSProperties = { position: "absolute", left: spot.x, top: spot.y };
  const dot = (
    <>
      <span style={{ ...origin, width: u(92), height: u(92), marginLeft: u(-46), marginTop: u(-46), borderRadius: "50%", border: `${u(3)}px solid ${paint}`, transform: `scale(${(0.2 + beat * 0.9).toFixed(3)})`, opacity: (1 - beat) * 0.8 * clamp01(at) }} />
      <span style={{ ...origin, width: u(24), height: u(24), marginLeft: u(-12), marginTop: u(-12), borderRadius: "50%", background: paint, border: `${u(5)}px solid #FFFFFF`, boxSizing: "border-box", transform: `scale(${(grown * (quiet ? 1.25 : 1)).toFixed(3)})`, boxShadow: `0 ${u(3)}px ${u(12)}px rgba(0,0,0,0.45)` }} />
    </>
  );
  if (kind === "pin") {
    const drop = 1 - ease("bounce", at / 0.75);
    return (
      <>
        <span style={{ ...origin, width: u(54), height: u(18), marginLeft: u(-27), marginTop: u(-9), borderRadius: "50%", background: "rgba(0,0,0,0.42)", filter: `blur(${u(4)}px)`, transform: `scale(${(1 - drop * 0.6).toFixed(3)})`, opacity: clamp01(at * 4) }} />
        <svg viewBox="0 0 60 80" style={{ ...origin, width: u(72), height: u(96), marginLeft: u(-36), marginTop: u(-94), transform: `translateY(${(-drop * u(260)).toFixed(1)}px)`, opacity: clamp01(at * 6), overflow: "visible" }}>
          <path d="M30 79C30 79 57 47 57 29A27 27 0 1 0 3 29C3 47 30 79 30 79Z" fill={paint} stroke="#FFFFFF" strokeWidth={3.4} />
          <circle cx={30} cy={29} r={10.5} fill={onPaint} />
        </svg>
        {quiet || !stop.name ? null : <span style={{ ...body, ...origin, transform: "translate(-50%, 0)", marginTop: u(12), fontSize: u(30), fontWeight: 600, whiteSpace: "nowrap", color: pen, textShadow: shade, opacity: clamp01((at - 0.4) * 4) }}>{stop.name}</span>}
      </>
    );
  }
  if (quiet || !stop.name) return dot;
  if (kind === "dot") {
    return <>{dot}<span style={{ ...heading, ...origin, marginLeft: u(26), transform: `translate(${((1 - ease("glide", at / 0.5)) * u(-16)).toFixed(1)}px, -54%)`, fontSize: u(40), lineHeight: 1, whiteSpace: "nowrap", color: pen, textShadow: shade, opacity: clamp01(at * 3) }}>{stop.name}</span></>;
  }
  return (
    <>
      <span style={{ ...origin, width: Math.max(1, u(2.5)), height: u(56), marginLeft: u(-1.25), marginTop: u(-62), background: "#FFFFFF", transformOrigin: "bottom", transform: `scaleY(${ease("glide", at / 0.35).toFixed(3)})`, boxShadow: `0 0 ${u(8)}px rgba(0,0,0,0.4)` }} />
      {dot}
      <div style={{ ...origin, ...surface, borderRadius: u(16), marginTop: u(-62), padding: `${u(12)}px ${u(20)}px ${u(13)}px`, transform: `translate(-50%, -100%) scale(${(0.7 + 0.3 * grown).toFixed(3)})`, transformOrigin: "50% 100%", opacity: clamp01((at - 0.1) * 5), whiteSpace: "nowrap", textAlign: "center" }}>
        <div style={{ ...heading, fontSize: u(34), lineHeight: 1.05, color: cardInk }}>{stop.name}</div>
        {stop.note ? <div style={{ ...body, fontSize: u(20), lineHeight: 1.25, color: mutedText, marginTop: u(3) }}>{stop.note}</div> : null}
      </div>
    </>
  );
}

function Title({ kind, stop, index, count, at, leaving, paint, pen, shade, surface, portrait, width, u, heading, body, cardInk, mutedText }: { kind: string; stop: MapStop; index: number; count: number; at: number; leaving: number; paint: string; pen: string; shade: string; surface: CSSProperties; portrait: boolean; width: number; u: Unit; heading: CSSProperties; body: CSSProperties; cardInk: string; mutedText: string }) {
  const [come, gone] = [ease("glide", at / 0.75), clamp01(leaving)];
  const place: CSSProperties = portrait ? { left: u(64), right: u(64), top: u(150) } : { left: u(88), bottom: u(214), maxWidth: width * 0.62 };
  if (kind === "card") {
    return (
      <div style={{ position: "absolute", ...place, right: undefined }}>
        <div style={{ ...surface, display: "inline-flex", alignItems: "center", gap: u(26), padding: `${u(24)}px ${u(34)}px`, opacity: clamp01(come * 1.6) * (1 - gone), transform: `translateX(${((1 - come) * u(-60) - gone * u(30)).toFixed(1)}px)` }}>
          <span style={{ width: u(6), alignSelf: "stretch", borderRadius: u(3), background: paint, transformOrigin: "top", transform: `scaleY(${come.toFixed(3)})` }} />
          <span>
            <span style={{ ...heading, display: "block", fontSize: u(62), lineHeight: 1.04, color: cardInk }}>{stop.name}</span>
            {stop.note ? <span style={{ ...body, display: "block", fontSize: u(28), lineHeight: 1.3, marginTop: u(6), color: mutedText }}>{stop.note}</span> : null}
          </span>
          {count > 1 ? <span style={{ ...body, alignSelf: "flex-start", fontSize: u(20), color: mutedText, whiteSpace: "nowrap" }}>{index + 1} / {count}</span> : null}
        </div>
      </div>
    );
  }
  const long = Math.max(1, ...stop.name.split(/\s+/).map((word) => word.length));
  const room = portrait ? width - u(128) : width * 0.62;
  const letters = Math.min(u(portrait ? 150 : 172), room / (long * 0.6));
  const line = (text: ReactNode, delay: number, style: CSSProperties) => {
    const t = ease("glide", (at - delay) / 0.75);
    return <div style={{ overflow: "hidden", padding: `${u(6)}px ${u(20)}px ${u(16)}px 0`, marginBottom: u(-14) }}><div style={{ ...style, transform: `translateY(${((1 - t) * 108 - gone * 40).toFixed(2)}%)`, opacity: clamp01(t * 2) * (1 - gone) }}>{text}</div></div>;
  };
  return (
    <div style={{ position: "absolute", ...place }}>
      {stop.note ? line(<><span style={{ display: "inline-block", width: u(46) * come, height: u(5), borderRadius: u(3), background: paint, marginRight: u(18), verticalAlign: "0.3em" }} />{stop.note}</>, 0.12, { ...body, fontSize: u(34), fontWeight: 600, lineHeight: 1.25, color: pen, textShadow: shade }) : null}
      {line(stop.name, 0, { ...heading, fontSize: letters, lineHeight: 0.98, color: pen, textShadow: shade })}
    </div>
  );
}

export const lookAround = define({
  name: "Look around in 360°",
  category: "Maps",
  seconds: 8,
  layout: "fill",
  fields: {
    photo: field.panorama("360° photo"),
    covers: field.number("The photo goes round", 360, 60, 360, 5, "°"),
    lean: field.number("Leans to the side", 0, -45, 45, 0.5, "°"),
    nod: field.number("Leans to the front", 0, -45, 45, 0.5, "°"),
    north: field.number("Its middle faces", 0, 0, 360, 1, "°"),
    turn: field.number("Starts looking to", -40, -180, 180, 1, "°"),
    tilt: field.number("Starts tilted", 2, -80, 80, 1, "°"),
    zoom: field.number("Starts with a view of", 82, 25, 120, 1, "°"),
    endTurn: field.number("Ends looking to", 55, -540, 540, 1, "°"),
    endTilt: field.number("Ends tilted", 6, -80, 80, 1, "°"),
    endZoom: field.number("Ends with a view of", 64, 25, 120, 1, "°"),
    planet: field.toggle("Begins as a little planet", true),
    title: field.text("Place", "Lower Parel"),
    note: field.text("Second line", "Mumbai, on a weekday morning"),
    compass: field.toggle("Compass", true),
    credit: field.text("Credit for the photo", ""),
    color: field.color("Light and compass", "accent"),
  },
  Component: ({ photo, covers, lean, nod, north, turn, tilt, zoom, endTurn, endTilt, endZoom, planet, title, note, compass, credit, color }) => {
    const { seconds, length, exit, u, palette, ramp, width: w, height: h, heading, body, portrait, textIn } = useGraphic();
    const paint = plainHex(tone(palette, color), "#FF7A3D");
    const ground = plainHex(palette.background, "#101216");
    const opens = planet ? Math.min(2.6, length * 0.4) : 0;
    const wrapped = planet ? 1 - ease("glide", (seconds - 0.35) / Math.max(0.1, opens)) : 0;
    const t = ease("smooth", (seconds - opens * 0.55) / Math.max(0.1, length - opens * 0.55));
    const [from, to] = [{ turn, tilt, fov: zoom }, { turn: endTurn, tilt: endTilt, fov: endZoom }];
    const at = (key: "turn" | "tilt" | "fov") => from[key] + (to[key] - from[key]) * t;
    const gaze = { turn: at("turn") - wrapped * 70, tilt: at("tilt") * (1 - wrapped) - 90 * wrapped, fov: at("fov") + (290 - at("fov")) * wrapped, planet: wrapped, lean, nod };
    const size = useMemo(() => ({ width: w, height: h }), [w, h]);
    const shown = ramp(opens * 0.75 + 0.2, opens * 0.75 + 0.95, "glide");
    const pen = textIn("#FFFFFF");
    const shade = `0 ${u(2)}px ${u(6)}px rgba(0,0,0,0.5), 0 ${u(8)}px ${u(40)}px rgba(0,0,0,0.6)`;
    const facing = (((gaze.turn + north) % 360) + 360) % 360;
    return (
      <div style={{ position: "absolute", inset: 0, overflow: "hidden", background: ground, opacity: ramp(0, 0.35) * (1 - exit) }}>
        <Panorama src={photo} gaze={gaze} covers={covers} size={size} colors={isLight(ground) ? ["#2A2D35", "#5C7FA8", paint] : ["#0B0D13", "#24324E", paint]} />
        <span style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(0,0,0,0.1), transparent 30% 55%, rgba(0,0,0,0.42))", opacity: shown }} />
        {title || note ? (
          <div style={{ position: "absolute", left: u(portrait ? 64 : 88), right: u(64), ...(portrait ? { top: u(150) } : { bottom: u(214) }), color: pen, textShadow: shade }}>
            {title ? <div style={{ overflow: "hidden", paddingBottom: u(14) }}><div style={{ ...heading, color: pen, fontSize: Math.min(u(portrait ? 116 : 128), (w * (portrait ? 0.86 : 0.66)) / Math.max(4, title.length * 0.52)), lineHeight: 1, whiteSpace: "nowrap", transform: `translateY(${((1 - shown) * 108).toFixed(2)}%)` }}>{title}</div></div> : null}
            {note ? <div style={{ ...body, color: pen, fontSize: u(34), fontWeight: 500, lineHeight: 1.3, opacity: ramp(opens * 0.75 + 0.5, opens * 0.75 + 1.1) }}>{note}</div> : null}
          </div>
        ) : null}
        {compass ? (
          <svg viewBox="-50 -50 100 100" style={{ position: "absolute", right: u(portrait ? 64 : 88), ...(portrait ? { bottom: u(160) } : { top: u(80) }), width: u(112), height: u(112), opacity: shown }}>
            <circle r={46} fill="rgba(8,10,14,0.55)" stroke="rgba(255,255,255,0.35)" strokeWidth={1.6} />
            <g transform={`rotate(${(-facing).toFixed(2)})`}>
              {Array.from({ length: 24 }, (_, i) => <path key={i} d={`M0 ${-42}V${i % 6 === 0 ? -35 : -38.5}`} transform={`rotate(${i * 15})`} stroke="#fff" strokeOpacity={i % 6 === 0 ? 0.9 : 0.45} strokeWidth={1.8} />)}
              <path d="M0 -31L7.5 0H-7.5Z" fill={paint} /><path d="M0 31L7.5 0H-7.5Z" fill="#fff" fillOpacity={0.85} />
            </g>
            <path d="M0 -50L4.5 -43H-4.5Z" fill="#fff" />
          </svg>
        ) : null}
        {credit ? <p style={{ ...body, position: "absolute", right: u(20), bottom: u(14), margin: 0, fontSize: u(portrait ? 17 : 15), lineHeight: 1.2, color: "rgba(255,255,255,0.88)", textShadow: `0 ${u(1)}px ${u(4)}px rgba(0,0,0,0.9)` }}>{credit}</p> : null}
      </div>
    );
  },
});

const place = (name: string, note: string, lng: number, lat: number, view: Partial<MapStop> = {}): MapStop => ({ name, note, lng, lat, zoom: 12.4, pitch: 48, bearing: 18, hold: 2.6, travel: 3.2, ...view });

export const OFFERS: Offers = [
  ["map_journey", { name: "From space to a city", params: { stops: [place("Mumbai", "19.0° N, 72.8° E", 72.8347, 18.9322, { zoom: 12.6, pitch: 50, hold: 3.4, travel: 4.2 })], line: "none", pins: "dot" }, seconds: 8 }],
  ["map_journey", { name: "Flight between cities", params: { ride: "plane", ending: "whole", opening: "slow" }, seconds: 15 }],
  ["map_journey", { name: "City in 3D", params: { stops: [place("Lower Manhattan", "New York", -74.0104, 40.7074, { zoom: 15.3, pitch: 62, bearing: 32, hold: 6, travel: 2.4 })], map: "brand", opening: "slow", line: "none", pins: "none", drift: 6 }, seconds: 8 }],
  ["map_journey", { name: "Earth at night", params: { stops: [place("India", "Seen at night", 78.5, 21.5, { zoom: 3.6, pitch: 24, bearing: 0, hold: 4, travel: 3.4 })], map: "night", line: "none", pins: "none" }, seconds: 7 }],
  ["map_journey", { name: "Countries on a globe", params: { stops: [place("South Asia", "", 80, 21, { zoom: 2.7, pitch: 0, bearing: 0, hold: 4, travel: 2.6 })], map: "brand", areas: ["India", "Sri Lanka", "Nepal", "Bangladesh"], line: "none", pins: "none", behind: "plain" }, seconds: 7 }],
  ["map_journey", { name: "Mountains", params: { stops: [place("Everest", "8,849 metres", 86.925, 27.955, { zoom: 11.2, pitch: 68, bearing: 28, hold: 6, travel: 4 })], relief: 1.3, line: "none", pins: "none", drift: 5 }, seconds: 10 }],
  ["look_around"],
  ["look_around", { name: "Slow look round", params: { planet: false, turn: -60, endTurn: 60, zoom: 74, endZoom: 74 }, seconds: 7 }],
];
export const GRAPHICS = { map_journey: mapJourney, look_around: lookAround };
