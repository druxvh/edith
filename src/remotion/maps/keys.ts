import { z } from "zod";

/**
 * Keys for maps, held here while the app runs. They are handed over by the settings in the editor, and by
 * the server when a video is made, and are never part of a video.
 */
export const MapKeysSchema = z.object({ maptiler: z.string().regex(/^[\w-]{6,80}$/).optional() });
export type MapKeys = z.infer<typeof MapKeysSchema>;
let keys: MapKeys = {};
const listeners = new Set<() => void>();
export const mapKeys = (): MapKeys => keys;
export function setMapKeys(next: MapKeys): void {
  if (next.maptiler === keys.maptiler) return;
  keys = { ...(next.maptiler && { maptiler: next.maptiler }) };
  for (const listener of listeners) listener();
}
export const onMapKeys = (listener: () => void): (() => void) => { listeners.add(listener); return () => void listeners.delete(listener); };
