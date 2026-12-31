import { addGraphic, reveal } from "@/components/studio/actions";
import { journeySeconds } from "@/lib/chat/settings";
import { updateOverlay } from "@/lib/edl/edit";
import { makeStop } from "@/lib/map/stops";
import { flightSeconds } from "@/remotion/maps/camera";
import { pausePlayback } from "@/store/playback-store";
import { editProject, useProjectStore } from "@/store/project-store";
import { setUi, useUiStore } from "@/store/ui-store";
import type { Place } from "@/types/map";
import type { MapStop, OverlayOf, Param, TimelineProject } from "@/types/timeline";

/** Commands for maps and 360° views, shared by the studio, the properties and the library. */

export const openStudio = (id: string) => setUi({ studio: id });
/** Leaves the studio with the playhead where the map, or the view, can be seen. */
export function closeStudio(): void {
  const { studio } = useUiStore.getState();
  setUi({ studio: null });
  if (studio) reveal({ track: "overlay", id: studio });
}

export type MapBlock = OverlayOf<"motion">;
export const mapBlock = (project: TimelineProject | null, id: string | null): MapBlock | undefined => { const found = project?.overlays.find((o) => o.id === id); return found?.type === "motion" ? found : undefined; };

/** Seconds a journey takes when nothing is hurried. */
export const plannedSeconds = journeySeconds;

/** Changes settings of a map. While its block is as long as the journey needs, it stays so. */
export function setMap(id: string, patch: Record<string, Param | undefined>, { field, label }: { /** Changes to one field that follow each other quickly are one step. */ field: string; label: string }): void {
  editProject((p) => updateOverlay(p, id, (o) => {
    if (o.type !== "motion") return o;
    const params = Object.fromEntries(Object.entries({ ...o.props.params, ...patch }).filter((entry): entry is [string, Param] => entry[1] !== undefined));
    const next = { ...o, props: { ...o.props, params } };
    if (o.props.kind !== "map_journey") return next;
    const [before, after] = [plannedSeconds(o.props.params), plannedSeconds(params)].map((s) => Math.round(s * p.fps));
    const fits = Math.abs(o.durationInFrames - before) <= 2 && before !== after;
    return fits ? { ...next, durationInFrames: Math.max(p.fps, Math.min(after, p.durationInFrames - o.startFrame)) } : next;
  }), { mergeKey: `map:${id}:${field}`, label });
}
/** Makes the block as long as the journey needs. */
export const fitLength = (id: string) => editProject((p) => updateOverlay(p, id, (o) => (o.type === "motion" ? { ...o, durationInFrames: Math.max(p.fps, Math.min(Math.round(plannedSeconds(o.props.params) * p.fps), p.durationInFrames - o.startFrame)) } : o)), { label: "Gave the map its time" });

export const stopAt = (place: Place, index: number, before?: MapStop): MapStop => makeStop({ name: place.name, note: place.detail.split(", ").slice(0, 2).join(", "), lng: place.lng, lat: place.lat, zoom: place.zoom, ...(before && { travel: flightSeconds(before, place) }) }, index);

/** Puts a map, or a 360° view, at the playhead and opens it. */
export function newMap(kind: "map_journey" | "look_around" = "map_journey"): void {
  const id = addGraphic({ block: { type: "motion", placement: "center", props: { kind, params: {} } }, seconds: kind === "map_journey" ? plannedSeconds({}) : 8 });
  if (!id) return;
  // It is shown in the studio now, not in the edit behind it.
  pausePlayback();
  openStudio(id);
}
export const isMapKind = (kind: string) => kind === "map_journey" || kind === "look_around";
export const currentBlock = (id: string | null): MapBlock | undefined => mapBlock(useProjectStore.getState().project, id);
