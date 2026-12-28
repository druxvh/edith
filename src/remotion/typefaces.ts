import { continueRender, delayRender } from "remotion";
import type { TypefaceId } from "../types/timeline";

/**
 * Typefaces a person can pick for captions and graphics, on top of the ones the looks use.
 * Each file is fetched the first time something on screen asks for it, and the frame waits for it.
 */
interface Typeface {
  name: string;
  family: string;
  /** The weights that exist, so one between them is never faked by the browser. */
  weights: readonly number[];
  italic?: boolean;
  /** What shows until the file is there, and if it never comes. */
  fallback: string;
  load: () => Promise<{ loadFont: unknown }>;
}
type Loader = (style: string, options: { weights: string[]; subsets: string[] }) => { waitUntilDone: () => Promise<unknown> };

const SANS = "ui-sans-serif, system-ui, sans-serif";
const SERIF = "ui-serif, Georgia, serif";
const ALL = [100, 200, 300, 400, 500, 600, 700, 800, 900] as const;

export const TYPEFACES: Record<TypefaceId, Typeface> = {
  "geist": { name: "Geist", family: "Geist", weights: ALL, italic: true, fallback: SANS, load: () => import("@remotion/google-fonts/Geist") },
  "inter-tight": { name: "Inter Tight", family: "Inter Tight", weights: ALL, italic: true, fallback: SANS, load: () => import("@remotion/google-fonts/InterTight") },
  "montserrat": { name: "Montserrat", family: "Montserrat", weights: ALL, italic: true, fallback: SANS, load: () => import("@remotion/google-fonts/Montserrat") },
  "poppins": { name: "Poppins", family: "Poppins", weights: ALL, italic: true, fallback: SANS, load: () => import("@remotion/google-fonts/Poppins") },
  "space-grotesk": { name: "Space Grotesk", family: "Space Grotesk", weights: [300, 400, 500, 600, 700], fallback: SANS, load: () => import("@remotion/google-fonts/SpaceGrotesk") },
  "funnel": { name: "Funnel Display", family: "Funnel Display", weights: [300, 400, 500, 600, 700, 800], fallback: SANS, load: () => import("@remotion/google-fonts/FunnelDisplay") },
  "bricolage": { name: "Bricolage", family: "Bricolage Grotesque", weights: [200, 300, 400, 500, 600, 700, 800], fallback: SANS, load: () => import("@remotion/google-fonts/BricolageGrotesque") },
  "unbounded": { name: "Unbounded", family: "Unbounded", weights: [200, 300, 400, 500, 600, 700, 800, 900], fallback: SANS, load: () => import("@remotion/google-fonts/Unbounded") },
  "syne": { name: "Syne", family: "Syne", weights: [400, 500, 600, 700, 800], fallback: SANS, load: () => import("@remotion/google-fonts/Syne") },
  "archivo-black": { name: "Archivo Black", family: "Archivo Black", weights: [400], fallback: SANS, load: () => import("@remotion/google-fonts/ArchivoBlack") },
  "anton": { name: "Anton", family: "Anton", weights: [400], fallback: SANS, load: () => import("@remotion/google-fonts/Anton") },
  "bebas": { name: "Bebas Neue", family: "Bebas Neue", weights: [400], fallback: SANS, load: () => import("@remotion/google-fonts/BebasNeue") },
  "instrument-serif": { name: "Instrument Serif", family: "Instrument Serif", weights: [400], italic: true, fallback: SERIF, load: () => import("@remotion/google-fonts/InstrumentSerif") },
  "playfair": { name: "Playfair", family: "Playfair Display", weights: [400, 500, 600, 700, 800, 900], italic: true, fallback: SERIF, load: () => import("@remotion/google-fonts/PlayfairDisplay") },
  "caveat": { name: "Caveat, handwritten", family: "Caveat", weights: [400, 500, 600, 700], fallback: "ui-rounded, cursive", load: () => import("@remotion/google-fonts/Caveat") },
  "marker": { name: "Marker", family: "Permanent Marker", weights: [400], fallback: "ui-rounded, cursive", load: () => import("@remotion/google-fonts/PermanentMarker") },
  "geist-mono": { name: "Geist Mono", family: "Geist Mono", weights: ALL, italic: true, fallback: "ui-monospace, Menlo, monospace", load: () => import("@remotion/google-fonts/GeistMono") },
  "doto": { name: "Doto, dot matrix", family: "Doto", weights: ALL, fallback: "ui-monospace, Menlo, monospace", load: () => import("@remotion/google-fonts/Doto") },
};

const asked = new Set<string>();

/** The closest weight the typeface really has. */
export const closestWeight = (id: TypefaceId, weight: number): number =>
  TYPEFACES[id].weights.reduce((best, w) => (Math.abs(w - weight) < Math.abs(best - weight) ? w : best));

/** The same styles without fetching anything, for places that only name a typeface. */
export function faceOf(id: TypefaceId, weight = 400): { fontFamily: string; fontWeight: number } {
  const face = TYPEFACES[id];
  return { fontFamily: `"${face.family}", ${face.fallback}`, fontWeight: closestWeight(id, weight) };
}

/** Styles for a typeface, fetching its file if this is the first time it is needed. Safe to call while rendering. */
export function typeface(id: TypefaceId, weight = 400, italic = false): { fontFamily: string; fontWeight: number; fontStyle: "normal" | "italic" } {
  const face = TYPEFACES[id];
  const real = closestWeight(id, weight);
  const slanted = italic && face.italic === true;
  const key = `${id}:${real}:${slanted}`;
  if (typeof document !== "undefined" && !asked.has(key)) {
    asked.add(key);
    const handle = delayRender(`Typeface ${face.name} ${real}`);
    face
      .load()
      .then((module) => (module.loadFont as Loader)(slanted ? "italic" : "normal", { weights: [String(real)], subsets: ["latin"] }).waitUntilDone())
      // Without the file the text still shows, in the fallback.
      .catch(() => asked.delete(key))
      .finally(() => continueRender(handle));
  }
  return { fontFamily: `"${face.family}", ${face.fallback}`, fontWeight: real, fontStyle: italic ? "italic" : "normal" };
}
