import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useDelayRender, useRemotionEnvironment } from "remotion";
import { viewsAhead, type JourneyPlan, type MapCamera } from "./camera";
import { loadCountries, pickCountries } from "./countries";
import { mapKeys, onMapKeys, type MapKeys } from "./keys";
import { mapStyle, type MapLook } from "./style";
import { MapView } from "./view";
import { useWaitFor } from "./waiting";

/** Where many small pictures of graphics are shown, none of them starts a map of its own. */
export const QuietContext = createContext(false);
export const QuietMaps = QuietContext.Provider;
const NONE: MapKeys = {};

/** The ground of a map graphic: real streets, coasts, mountains and buildings, seen by a camera that is worked out elsewhere. */
export function RealMap({ look, camera, areas = [], areaColor, strength = 1, journey, at = 0, length, style }: { look: Omit<MapLook, "areas" | "maptiler">; camera: MapCamera; /** Names of countries that stand out. */ areas?: readonly string[]; areaColor: string; strength?: number; /** Where the camera will go, so that the ground can be fetched ahead of it. */ journey?: JourneyPlan; /** Seconds into it, and how long it lasts. */ at?: number; length?: number; style?: CSSProperties }) {
  const quiet = useContext(QuietContext);
  const keys = useSyncExternalStore(onMapKeys, mapKeys, () => NONE);
  const { isRendering, isPlayer } = useRemotionEnvironment();
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<MapView | null>(null);
  const [failed, setFailed] = useState(false);
  /** Things under way that the map cannot be shown well without. */
  const [lacks, setLacks] = useState(0);
  useWaitFor(lacks > 0);
  /** Where in the journey this is, for work that takes longer than a frame. */
  const time = useRef({ at, length });
  useLayoutEffect(() => { time.current = { at, length }; }, [at, length]);
  const [shapes, setShapes] = useState<GeoJSON.FeatureCollection | null>(null);
  const wanted = areas.join("\n");

  useEffect(() => {
    if (quiet || !wanted) return;
    let live = true;
    const handle = isRendering ? delayRender("Shapes of countries") : null;
    const done = () => { if (handle !== null) continueRender(handle); };
    loadCountries().then((all) => { if (live) setShapes(pickCountries(all, wanted.split("\n"))); }).catch(() => undefined).finally(done);
    return () => { live = false; done(); };
  }, [quiet, wanted, isRendering, delayRender, continueRender]);

  const { base, accent, background, text, buildings, names, borders, relief, globe } = look;
  const { maptiler } = keys;
  const dress = useMemo(() => mapStyle({ base, accent, background, text, buildings, names, borders, relief, globe, draft: !isRendering, ...(maptiler && { maptiler }), areas: wanted && shapes ? { shapes, color: areaColor } : null }), [base, accent, background, text, buildings, names, borders, relief, globe, isRendering, maptiler, wanted, shapes, areaColor]);

  const first = useRef({ dress, camera });
  useLayoutEffect(() => { first.current = { dress, camera }; });
  useLayoutEffect(() => {
    if (quiet || !box.current) return;
    // Photographs shimmer when they move, unless they are drawn finer than they are shown.
    const fine = isRendering ? window.devicePixelRatio * (base === "satellite" || base === "night" ? 1.5 : 1.25) : 1;
    const made = new MapView(box.current, first.current.dress, first.current.camera, { pixelRatio: fine, maxCanvasSize: [8192, 8192], ...(isRendering && { maxTileCacheZoomLevels: 5, refreshExpiredTiles: false }) });
    view.current = made;
    const handle = isRendering ? delayRender("Starting the map", { timeoutInMilliseconds: 120_000 }) : null;
    let lacking = true;
    setLacks((n) => n + 1);
    const done = () => { if (handle !== null) continueRender(handle); if (lacking) setLacks((n) => n - 1); lacking = false; };
    made.ready.catch((error: unknown) => {
      // An export without its map would be worse than none. While editing, the rest can still be seen.
      if (isRendering) cancelRender(error instanceof Error ? error : new Error("The map could not be drawn."));
      else setFailed(true);
    }).finally(done);
    return () => { made.remove(); view.current = null; done(); };
  }, [quiet, isRendering, base, delayRender, continueRender, cancelRender]);

  useLayoutEffect(() => { view.current?.dress(dress); }, [dress]);

  const { lng, lat, zoom, pitch, bearing, elevation = 0 } = camera;
  useLayoutEffect(() => {
    const current = view.current;
    if (!current) return;
    current.pickOut(strength, base === "satellite" || base === "night" ? 0.42 : 0.6);
    current.show({ lng, lat, zoom, pitch, bearing, elevation });
    if (!isRendering) return;
    const handle = delayRender("Drawing the map", { timeoutInMilliseconds: 160_000 });
    current.settled().then(({ complete }) => { if (!complete) console.warn("[edith] Part of the map did not arrive."); }).catch(() => undefined).finally(() => { current.pickOut(strength, base === "satellite" || base === "night" ? 0.42 : 0.6); continueRender(handle); });
    return () => continueRender(handle);
  }, [lng, lat, zoom, pitch, bearing, elevation, strength, base, dress, isRendering, delayRender, continueRender]);

  /** While playing, nothing waits for a tile, so the ground of the whole journey is fetched before it starts. */
  const scouted = useRef(false);
  useEffect(() => {
    const current = view.current;
    if (!isPlayer || quiet || !journey || journey.stops.length === 0 || !current) return;
    let lacking = true;
    setLacks((n) => n + 1);
    const done = () => { clearTimeout(begin); if (lacking) setLacks((n) => n - 1); lacking = false; };
    // Someone who drags a slider changes the journey many times a second.
    const begin = setTimeout(() => { scouted.current = true; void current.scout(viewsAhead(journey, time.current.length), time.current.at).finally(done); }, scouted.current ? 700 : 0);
    return done;
  }, [isPlayer, quiet, journey, base, globe, relief, maptiler]);

  // What the map is made of is written on it, for tests and for anyone who wants to know.
  return (
    <div ref={box} data-map={JSON.stringify({ ...look, areas, areaColor })} style={{ position: "absolute", inset: 0, ...style }}>
      {failed ? <p style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%, -50%)", margin: 0, font: "500 26px system-ui", color: text, opacity: 0.7 }}>The map could not be drawn on this computer.</p> : null}
    </div>
  );
}
