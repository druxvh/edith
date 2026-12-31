import { create } from "zustand";
import { z } from "zod";
import { packPreset, unpackPreset } from "@/store/preset-file";
import { EditDirectionSchema, type EditDirection } from "@/types/direction";
import { mended } from "@/lib/mend";
import { onOtherTab } from "@/store/other-tabs";

/** Directions, kept in this browser. The stills on them are files the app has stored. */
const KEY = "edith:directions:v1";
const StoredSchema = z.object({ directions: z.array(z.unknown()) });

interface DirectionState {
  /** Newest first. */
  directions: EditDirection[];
}

function load(): DirectionState {
  try {
    const stored = StoredSchema.parse(JSON.parse(localStorage.getItem(KEY) ?? "null"));
    return { directions: stored.directions.flatMap((one) => { const direction = mended(EditDirectionSchema, one); return direction ? [direction] : []; }) };
  } catch {
    return { directions: [] };
  }
}

export const useDirections = create<DirectionState>()(() => (typeof window === "undefined" ? { directions: [] } : load()));
onOtherTab([KEY], () => useDirections.setState(load()));

function keep(next: DirectionState): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch (error) {
    console.warn("The direction could not be saved", error);
    return false;
  }
  useDirections.setState(next);
  return true;
}

export const directionById = (id: string | null | undefined): EditDirection | undefined => useDirections.getState().directions.find((d) => d.id === id);

/** Adds a direction or replaces the one with its id. False when the browser has no room left. */
export const saveDirection = (direction: EditDirection): boolean => keep({ directions: [direction, ...useDirections.getState().directions.filter((d) => d.id !== direction.id)] });
export const removeDirectionById = (id: string): void => void keep({ directions: useDirections.getState().directions.filter((d) => d.id !== id) });

export const directionFile = (direction: EditDirection): Promise<Blob> => packPreset("direction", direction);
export async function readDirectionFile(file: Blob, id: string): Promise<EditDirection> {
  const direction = await unpackPreset("direction", EditDirectionSchema, file);
  if (!direction) throw new Error("That is not a direction from Edith.");
  return { ...direction, id, updatedAt: Date.now() };
}
