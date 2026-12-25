import type { Layer } from "../../types/timeline";
import { CAPTIONS_LAYER, DIRECTOR_LAYER, EFFECTS_LAYER, GRAPHICS_LAYER, MUSIC_LAYER, VIDEO_LAYER } from "./layers";

type Loose = Record<string, unknown>;
const isRecord = (value: unknown): value is Loose => typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown): Loose[] => (Array.isArray(value) ? value.filter(isRecord) : []);

/**
 * Brings a project saved by an earlier version up to date, before it is checked against the
 * schema. Projects made before layers had three numbered graphics tracks and two sound tracks,
 * with separate lists of the hidden and locked ones. Anything current is returned untouched.
 */
export function upgradeProject(raw: unknown): unknown {
  if (!isRecord(raw) || Array.isArray(raw.layers)) return raw;
  const { hiddenLanes, lockedLanes, ...project } = raw;
  const flags = (lane: string) => ({
    ...(Array.isArray(hiddenLanes) && hiddenLanes.includes(lane) && { hidden: true }),
    ...(Array.isArray(lockedLanes) && lockedLanes.includes(lane) && { locked: true }),
  });
  const layerForTrack = [DIRECTOR_LAYER, GRAPHICS_LAYER, "graphics-2"];
  const overlays = list(project.overlays).map(({ track, ...overlay }) => ({ ...overlay, layer: layerForTrack[Number(track ?? 0)] ?? GRAPHICS_LAYER }));
  const audio = list(project.audio).map(({ track, ...block }) => ({ ...block, layer: track === 0 ? MUSIC_LAYER : EFFECTS_LAYER }));

  const layers: Layer[] = [
    { id: CAPTIONS_LAYER, kind: "captions", name: "Captions", ...flags("captions") },
    ...(overlays.some((o) => o.layer === "graphics-2") ? [{ id: "graphics-2", kind: "graphics" as const, name: "Graphics 2", ...flags("overlay-2") }] : []),
    { id: GRAPHICS_LAYER, kind: "graphics", name: "Graphics", ...flags("overlay-1") },
    { id: DIRECTOR_LAYER, kind: "graphics", name: "AI graphics", label: "blue", ...flags("overlay-0") },
    { id: VIDEO_LAYER, kind: "video", name: "Video", ...flags("video"), ...(Array.isArray(hiddenLanes) && hiddenLanes.includes("voice") && { muted: true }) },
    { id: MUSIC_LAYER, kind: "sound", name: "Music", ...flags("audio-0") },
    { id: EFFECTS_LAYER, kind: "sound", name: "Sound effects", ...flags("audio-1") },
  ];
  return { ...project, overlays, ...(project.audio !== undefined && { audio }), layers };
}
