import type { ExpressionSpecification, FilterSpecification, LayerSpecification, SourceSpecification, StyleSpecification } from "maplibre-gl";

/**
 * What the ground looks like. The maps are drawn from open data, in colours of our own, so that a map in a
 * video looks like the rest of it. Where someone has a MapTiler key, satellite pictures get sharp enough to
 * see single houses.
 */
export const BASES = [["satellite", "Satellite"], ["night", "Earth at night"], ["brand", "Your colours"], ["light", "Light"], ["dark", "Dark"], ["colour", "Street map"]] as const;
export type MapBase = (typeof BASES)[number][0];
export const BORDERS = [["all", "All, disputed ones dotted"], ["none", "None"], ["IN", "As India draws them"], ["CN", "As China draws them"], ["PK", "As Pakistan draws them"], ["UA", "As Ukraine draws them"], ["RU", "As Russia draws them"], ["IL", "As Israel draws them"], ["PS", "As Palestine draws them"], ["MA", "As Morocco draws them"]] as const;

export interface MapLook {
  base: MapBase;
  /** Colours of the video, as hex. */
  accent: string;
  background: string;
  text: string;
  buildings: boolean;
  /** Names on the map itself. */
  names: "none" | "english" | "local";
  borders: (typeof BORDERS)[number][0];
  /** How far mountains are drawn out. 0 leaves the ground flat. */
  relief: number;
  globe: boolean;
  /** Shapes of countries that stand out, and their colour. */
  areas?: { shapes: GeoJSON.FeatureCollection; color: string } | null;
  maptiler?: string;
  /** For looking at while editing. The pictures of the night come from a slow server, and a quarter of them is enough for that. */
  draft?: boolean;
}

/* ------------------------------------------------------------------ */
/* Colours                                                             */
/* ------------------------------------------------------------------ */

type Rgb = [number, number, number];
const rgb = (color: string): Rgb => {
  const hex = /^#([0-9a-f]{6})/i.exec(color)?.[1];
  if (hex) return [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as Rgb;
  const parts = color.match(/[\d.]+/g)?.slice(0, 3).map(Number);
  return parts?.length === 3 ? (parts as Rgb) : [128, 128, 128];
};
const hexOf = (c: Rgb) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
export const mix = (a: string, b: string, share: number): string => { const [p, q] = [rgb(a), rgb(b)]; return hexOf([0, 1, 2].map((i) => p[i] + (q[i] - p[i]) * share) as Rgb); };
export const isLight = (color: string): boolean => { const [r, g, b] = rgb(color); return (r * 0.299 + g * 0.587 + b * 0.114) / 255 > 0.55; };

export const plainHex = (color: string, fallback: string): string => (/^#[0-9a-f]{6}/i.test(color) ? color.slice(0, 7) : fallback);
/** The colours of the video that a map needs, as plain hex. */
export const coloursFor = (palette: { background: string; text: string }, accent: string): Pick<MapLook, "accent" | "background" | "text"> => ({ accent: plainHex(accent, "#FF7A3D"), background: plainHex(palette.background, "#101216"), text: plainHex(palette.text, "#FFFFFF") });

export interface GroundColours { land: string; water: string; green: string; ice: string; road: string; bigRoad: string; edge: string; building: string; border: string; ink: string; halo: string; /** How the look of the ground is lit, for hills. */ dark: boolean }
/** The colours of the ground, for each kind of map. */
export function groundColours({ base, accent, background, text }: Pick<MapLook, "base" | "accent" | "background" | "text">): GroundColours {
  switch (base) {
    case "light": return { land: "#F1EEE8", water: "#C6D6E0", green: "#DDE5D2", ice: "#FFFFFF", road: "#FFFFFF", bigRoad: "#FFFFFF", edge: "#DAD4C8", building: "#E2DCD0", border: "#A79F91", ink: "#4B463D", halo: "#F7F5F0", dark: false };
    case "dark": return { land: "#16181D", water: "#0A0C10", green: "#1A211E", ice: "#23262D", road: "#262A32", bigRoad: "#353A45", edge: "#0E1014", building: "#2A2E37", border: "#565D6B", ink: "#C6CBD5", halo: "#0C0E12", dark: true };
    case "colour": return { land: "#F5F0E6", water: "#8CC6E6", green: "#C3E0AC", ice: "#FFFFFF", road: "#FFFFFF", bigRoad: "#FFD37C", edge: "#DCCFB8", building: "#E8DDCA", border: "#9C8F7E", ink: "#3E3A33", halo: "#FFFFFF", dark: false };
    case "satellite": return { land: "#23301F", water: "#1D3A55", green: "#2B3A25", ice: "#FFFFFF", road: "#D9D4C8", bigRoad: "#F3E9CE", edge: "#3A3A33", building: "#D8D4CC", border: "#FFFFFF", ink: "#FFFFFF", halo: "#10151B", dark: true };
    case "night": return { land: "#0B0F1C", water: "#05070E", green: "#0D1220", ice: "#1A2030", road: "#5A4A2C", bigRoad: "#C89B4A", edge: "#05070E", building: "#1D2436", border: "#8390B0", ink: "#FFE7B8", halo: "#05070E", dark: true };
    case "brand": {
      const light = isLight(background);
      // Pale grounds keep the brand quiet and tint the water. Dark ones glow a little.
      return light
        ? { land: mix(background, text, 0.035), water: mix(background, accent, 0.24), green: mix(background, accent, 0.1), ice: mix(background, "#FFFFFF", 0.6), road: mix(background, "#FFFFFF", 0.75), bigRoad: mix(background, accent, 0.42), edge: mix(background, text, 0.14), building: mix(background, text, 0.12), border: mix(background, text, 0.42), ink: text, halo: background, dark: false }
        : { land: mix(background, text, 0.09), water: mix(background, "#000000", 0.42), green: mix(background, accent, 0.13), ice: mix(background, text, 0.18), road: mix(background, text, 0.2), bigRoad: mix(background, accent, 0.5), edge: mix(background, "#000000", 0.3), building: mix(background, text, 0.22), border: mix(background, text, 0.46), ink: text, halo: background, dark: true };
    }
  }
}

/* ------------------------------------------------------------------ */
/* Where it comes from                                                 */
/* ------------------------------------------------------------------ */

const STREETS = "https://tiles.openfreemap.org/planet";
const GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
const FROM_ABOVE = "https://tiles.versatiles.org/tiles/satellite-raster/{z}/{x}/{y}";
const AT_NIGHT = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png";
export const HEIGHTS = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp";
const closeUp = (key: string) => `https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=${encodeURIComponent(key)}`;

/** Who has to be named on screen for a map, as short as their terms allow. */
export function creditsFor({ base, relief, maptiler }: Pick<MapLook, "base" | "relief" | "maptiler">): string {
  const parts = ["© OpenStreetMap", "OpenFreeMap © OpenMapTiles"];
  if (base === "satellite") parts.push(maptiler ? "© MapTiler" : "VersaTiles, contains Copernicus Sentinel data");
  if (base === "night") parts.push("NASA Earth Observatory");
  if (relief > 0) parts.push("© Mapterhorn");
  return parts.join(" · ");
}

/** Free satellite pictures end about here. Closer in, the street map takes over with its buildings. */
const SOFT_FROM = 12.6;
const SOFT_TO = 14.2;

const zoomed = (...stops: [zoom: number, value: number | ExpressionSpecification][]): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], ...stops.flat()] as unknown as ExpressionSpecification;
const wide = (...stops: [zoom: number, value: number][]): ExpressionSpecification => ["interpolate", ["exponential", 1.5], ["zoom"], ...stops.flat()] as unknown as ExpressionSpecification;

export function mapStyle(look: MapLook): StyleSpecification {
  const { base, names, borders, buildings, relief, globe, areas, maptiler, draft } = look;
  const c = groundColours(look);
  const photo = base === "satellite" || base === "night";
  const sharp = base === "satellite" && Boolean(maptiler);
  /** 1 where a photograph is shown, 0 where the drawn map has taken over. */
  const fades = base === "night" ? [6.4, 7.8] : [SOFT_FROM, SOFT_TO];
  const underPhoto = (value: number): number | ExpressionSpecification => (!photo ? value : sharp ? 0 : zoomed([fades[0], 0], [fades[1], value]));

  const sources: Record<string, SourceSpecification> = { streets: { type: "vector", url: STREETS } };
  if (base === "satellite") sources.photo = maptiler ? { type: "raster", tiles: [closeUp(maptiler)], tileSize: 512, maxzoom: 20 } : { type: "raster", tiles: [FROM_ABOVE], tileSize: 512, maxzoom: 12 };
  if (base === "night") sources.photo = { type: "raster", tiles: [AT_NIGHT], tileSize: draft ? 512 : 256, maxzoom: 8 };
  if (relief > 0) for (const id of ["heights", "hills"]) sources[id] = { type: "raster-dem", tiles: [HEIGHTS], tileSize: 512, maxzoom: 12, encoding: "terrarium" };
  if (areas) sources.areas = { type: "geojson", data: areas.shapes, tolerance: 0.2 };

  const from = (id: string, layer: string, filter?: FilterSpecification) => ({ id, source: "streets", "source-layer": layer, ...(filter && { filter }) });
  const layers: LayerSpecification[] = [
    // Under a photograph from above lies the sea, and close by, where the photograph gets thin, dry ground.
    { id: "land", type: "background", paint: { "background-color": base === "satellite" ? (["interpolate", ["linear"], ["zoom"], 10.5, c.water, SOFT_FROM, "#6A6A58"] as unknown as ExpressionSpecification) : c.land } },
    { ...from("cover", "landcover", ["in", ["get", "class"], ["literal", ["wood", "grass", "wetland"]]]), type: "fill", paint: { "fill-color": c.green, "fill-opacity": underPhoto(0.75) } },
    { ...from("park", "park"), type: "fill", minzoom: 6, paint: { "fill-color": c.green, "fill-opacity": underPhoto(0.8) } },
    { ...from("ice", "landcover", ["==", ["get", "class"], "ice"]), type: "fill", paint: { "fill-color": c.ice, "fill-opacity": underPhoto(0.8) } },
  ];
  if (photo) {
    layers.push({ id: "photo", type: "raster", source: "photo", paint: { "raster-fade-duration": 0, "raster-resampling": "linear", "raster-opacity": sharp ? 1 : zoomed([fades[0], 1], [fades[1], base === "night" ? 0 : 0.5]), ...(base === "satellite" && { "raster-contrast": 0.06, "raster-saturation": 0.05 }), ...(base === "night" && { "raster-contrast": 0.18, "raster-saturation": 0.1 }) } });
  }
  // Seas on free satellite pictures are full of seams close to the coast, so the drawn water goes over them.
  layers.push(
    { ...from("water", "water", ["!=", ["get", "brunnel"], "tunnel"]), type: "fill", paint: { "fill-color": c.water, "fill-antialias": true, "fill-opacity": base === "satellite" ? (sharp ? 0 : zoomed([7, 0], [9.5, 0.9])) : base === "night" ? zoomed([6, 0], [7.5, 1]) : 1 } },
    { ...from("river", "waterway"), type: "line", minzoom: 8, paint: { "line-color": c.water, "line-width": wide([8, 0.6], [20, 12]), "line-opacity": underPhoto(1) } },
  );
  if (relief > 0) layers.push({ id: "hills", type: "hillshade", source: "hills", paint: { "hillshade-exaggeration": photo ? 0.22 : c.dark ? 0.5 : 0.35, "hillshade-shadow-color": c.dark ? "#000000" : mix(c.land, "#3A2F22", 0.55), "hillshade-highlight-color": c.dark ? mix(c.land, "#FFFFFF", 0.25) : "#FFFFFF", "hillshade-accent-color": c.dark ? "#000000" : mix(c.land, "#3A2F22", 0.3) } });
  if (areas) layers.push(
    { id: "areas", type: "fill", source: "areas", paint: { "fill-color": areas.color, "fill-opacity": 0, "fill-antialias": true } },
    { id: "areas-edge", type: "line", source: "areas", layout: { "line-join": "round" }, paint: { "line-color": areas.color, "line-width": zoomed([0, 1.6], [6, 4], [12, 6]), "line-opacity": 0 } },
  );

  // Roads, small ones first, so that the big ones lie on top.
  const roads: [id: string, classes: string[], minzoom: number, width: [number, number][], color: string][] = [
    ["lanes", ["minor", "service", "track"], 12.5, [[12.5, 0.4], [14, 2], [20, 26]], c.road],
    ["streets", ["tertiary", "secondary"], 9, [[9, 0.4], [14, 3.4], [20, 38]], c.road],
    ["avenues", ["primary", "trunk"], 6.5, [[6.5, 0.5], [14, 5], [20, 46]], c.bigRoad],
    ["motorways", ["motorway"], 5, [[5, 0.6], [14, 6.5], [20, 54]], c.bigRoad],
  ];
  const roadStrength = photo && sharp ? 0 : base === "satellite" ? zoomed([11, 0], [SOFT_FROM, 0.35], [SOFT_TO, 0.95]) : base === "night" ? zoomed([5, 0], [8, 0.85]) : 1;
  if (roadStrength !== 0) {
    for (const [id, classes, minzoom, width, color] of roads) {
      const filter: FilterSpecification = ["all", ["in", ["get", "class"], ["literal", classes]], ["!=", ["get", "brunnel"], "tunnel"]];
      if (!c.dark) layers.push({ ...from(`${id}-edge`, "transportation", filter), type: "line", minzoom: Math.max(minzoom, 11), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.edge, "line-width": wide(...width.map(([z, w]): [number, number] => [z, w + 1.6])), "line-opacity": roadStrength } });
      layers.push({ ...from(id, "transportation", filter), type: "line", minzoom, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": color, "line-width": wide(...width), "line-opacity": roadStrength } });
    }
    layers.push({ ...from("rails", "transportation", ["==", ["get", "class"], "rail"]), type: "line", minzoom: 11, paint: { "line-color": c.border, "line-width": wide([11, 0.5], [20, 4]), "line-opacity": 0.4 } });
  }

  if (borders !== "none") {
    const strength = photo ? 0.62 : 0.85;
    const settled: FilterSpecification = ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1], ["!=", ["get", "disputed"], 1]];
    const disputed: FilterSpecification = ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1], ["==", ["get", "disputed"], 1], ...(borders === "all" ? [] : [["==", ["get", "claimed_by"], borders] as FilterSpecification])] as FilterSpecification;
    const width = zoomed([0, 0.7], [5, 1.7], [10, 3]);
    layers.push(
      { ...from("states", "boundary", ["all", ["==", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]]), type: "line", minzoom: 4, paint: { "line-color": c.border, "line-width": zoomed([4, 0.5], [10, 1.4]), "line-dasharray": [3, 2], "line-opacity": strength * 0.5 } },
      { ...from("borders", "boundary", settled), type: "line", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.border, "line-width": width, "line-opacity": strength } },
      { ...from("disputed", "boundary", disputed), type: "line", layout: { "line-join": "round" }, paint: { "line-color": c.border, "line-width": width, "line-opacity": strength, ...(borders === "all" && { "line-dasharray": [1.5, 1.8] }) } },
    );
  }

  if (buildings) {
    layers.push({
      ...from("buildings", "building", ["!=", ["get", "hide_3d"], true]), type: "fill-extrusion", minzoom: 13,
      paint: {
        "fill-extrusion-color": sharp ? "#E4E0D8" : c.building,
        "fill-extrusion-height": zoomed([13, 0], [14.6, ["coalesce", ["get", "render_height"], 6] as unknown as ExpressionSpecification]),
        "fill-extrusion-base": zoomed([13, 0], [14.6, ["coalesce", ["get", "render_min_height"], 0] as unknown as ExpressionSpecification]),
        "fill-extrusion-opacity": zoomed([13, 0], [13.8, sharp ? 0.82 : 0.96]),
        "fill-extrusion-vertical-gradient": true,
      },
    });
  }

  if (names !== "none") {
    const words: ExpressionSpecification = names === "english" ? ["coalesce", ["get", "name:en"], ["get", "name:latin"], ["get", "name"]] : ["get", "name"];
    const text = (size: ExpressionSpecification, bold: boolean, extra: object = {}) => ({ "text-field": words, "text-font": [bold ? "Noto Sans Bold" : "Noto Sans Regular"], "text-size": size, "text-max-width": 8, "text-padding": 6, ...extra });
    const paint = { "text-color": c.ink, "text-halo-color": c.halo, "text-halo-width": photo ? 1.6 : 1.3, "text-halo-blur": photo ? 0.8 : 0.4 };
    const place = (id: string, classes: string[], minzoom: number, maxzoom: number, size: ExpressionSpecification, bold: boolean, extra?: object): LayerSpecification => ({ ...from(id, "place", ["in", ["get", "class"], ["literal", classes]]), type: "symbol", minzoom, maxzoom, layout: { ...text(size, bold, extra), "symbol-sort-key": ["coalesce", ["get", "rank"], 99] }, paint });
    layers.push(
      { ...from("road-names", "transportation_name"), type: "symbol", minzoom: 14.5, layout: { ...text(zoomed([14.5, 15], [18, 22]), false), "symbol-placement": "line" }, paint: { ...paint, "text-opacity": 0.8 } },
      place("suburbs", ["suburb", "neighbourhood", "quarter"], 12.5, 17, zoomed([12, 17], [16, 26]), false, { "text-letter-spacing": 0.08 }),
      place("towns", ["town", "village"], 8.5, 15, zoomed([8, 16], [14, 28]), false),
      place("cities", ["city"], 4.2, 13.5, zoomed([4, 18], [12, 38]), true),
      place("states-names", ["state", "province"], 5, 8, zoomed([5, 16], [8, 22]), false, { "text-letter-spacing": 0.12, "text-transform": "uppercase" }),
      place("countries", ["country"], 1.6, 7, zoomed([1.6, 17], [6, 34]), true, { "text-letter-spacing": 0.04 }),
    );
  }

  return {
    version: 8,
    glyphs: GLYPHS,
    sources,
    layers,
    projection: { type: globe ? "globe" : "mercator" },
    light: { anchor: "viewport", color: "#ffffff", intensity: c.dark ? 0.42 : 0.3, position: [1.2, 210, 32] },
    transition: { duration: 0, delay: 0 },
    ...(relief > 0 && { terrain: { source: "heights", exaggeration: relief } }),
    sky: {
      "sky-color": base === "satellite" ? "#6FA8DC" : base === "night" ? "#070B18" : mix(c.water, c.halo, 0.4),
      "horizon-color": base === "satellite" ? "#DCEBF7" : base === "night" ? "#1A2340" : c.halo,
      "fog-color": base === "satellite" ? "#C9DCEB" : base === "night" ? "#0C1224" : mix(c.land, c.halo, 0.5),
      "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.82,
      "atmosphere-blend": base === "satellite" ? zoomed([0, 0.85], [5, 0.7], [7.5, 0]) : 0,
    },
  };
}

/** Colour for words that stand on a map with a pale ground, where white ones would not be read. Undefined on dark ones. */
export function inkOnMap(base: MapBase, palette: { background: string; text: string }): string | undefined {
  const { background, text } = coloursFor(palette, "#FF7A3D");
  if (groundColours({ base, accent: "#FF7A3D", background, text }).dark) return undefined;
  return isLight(text) ? "#15130F" : text;
}
