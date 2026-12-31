/**
 * Shapes of countries, from Natural Earth, which is in the public domain. It draws borders the way they are
 * controlled on the ground, and not the way any one country claims them.
 */
type Shapes = GeoJSON.FeatureCollection<GeoJSON.Geometry, { name: string }>;
let shapes: Promise<Shapes> | undefined;
export function loadCountries(): Promise<Shapes> {
  shapes ??= Promise.all([import("topojson-client"), import("world-atlas/countries-50m.json")]).then(([{ feature }, atlas]) => {
    const world = ("default" in atlas ? atlas.default : atlas) as unknown as Parameters<typeof feature>[0];
    return feature(world, world.objects.countries) as unknown as Shapes;
  });
  shapes.catch(() => { shapes = undefined; });
  return shapes;
}

const plain = (name: string) => name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z ]/g, " ").replace(/\b(the|republic of|kingdom of)\b/g, " ").replace(/\s+/g, " ").trim();
/** What people say, and what the atlas says. */
const ALSO: Record<string, string> = {
  usa: "united states of america", us: "united states of america", america: "united states of america", "united states": "united states of america", uk: "united kingdom", britain: "united kingdom", "great britain": "united kingdom", england: "united kingdom",
  uae: "united arab emirates", emirates: "united arab emirates", korea: "south korea", "north korea": "north korea", "czech republic": "czechia", holland: "netherlands", bharat: "india", hindustan: "india", burma: "myanmar", ivory: "cote d ivoire", "ivory coast": "cote d ivoire",
  congo: "congo", drc: "dem rep congo", "democratic of congo": "dem rep congo", "south sudan": "s sudan", bosnia: "bosnia and herz", "bosnia and herzegovina": "bosnia and herz", "dominican republic": "dominican rep", "central african republic": "central african rep", "north macedonia": "macedonia", turkiye: "turkey", swaziland: "eswatini", "western sahara": "w sahara", "equatorial guinea": "eq guinea", "solomon islands": "solomon is", "falkland islands": "falkland is", vatican: "vatican",
};
/** Finds countries by the names people use. Names that are not known are left out. */
export function pickCountries(all: Shapes, names: readonly string[]): Shapes {
  const wanted = names.map(plain).filter(Boolean);
  const features = wanted.flatMap((name) => {
    const real = ALSO[name] ?? name;
    const found = all.features.find((f) => plain(f.properties.name) === real) ?? all.features.find((f) => plain(f.properties.name).startsWith(real) && real.length > 3);
    return found ? [found] : [];
  });
  return { type: "FeatureCollection", features: [...new Set(features)] };
}
