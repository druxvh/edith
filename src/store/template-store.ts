import { create } from "zustand";
import { z } from "zod";
import { packPreset, unpackPreset } from "@/store/preset-file";
import { BrandTemplateSchema, type BrandTemplate } from "@/types/template";
import { mended } from "@/lib/mend";
import { onOtherTab } from "@/store/other-tabs";

/** Brand templates, kept in this browser. Their pictures and sounds are files the app has stored. */
const KEY = "edith:templates:v1";
const StoredSchema = z.object({ templates: z.array(z.unknown()), standard: z.string().nullable() });

interface TemplateState {
  /** Newest first. */
  templates: BrandTemplate[];
  /** The one new videos start with, or null for none. */
  standard: string | null;
}

function load(): TemplateState {
  try {
    const stored = StoredSchema.parse(JSON.parse(localStorage.getItem(KEY) ?? "null"));
    // One that cannot be read any more must not take the others with it.
    const templates = stored.templates.flatMap((one) => { const template = mended(BrandTemplateSchema, one); return template ? [template] : []; });
    return { templates, standard: templates.some((t) => t.id === stored.standard) ? stored.standard : null };
  } catch {
    return { templates: [], standard: null };
  }
}

export const useTemplates = create<TemplateState>()(() => (typeof window === "undefined" ? { templates: [], standard: null } : load()));
onOtherTab([KEY], () => useTemplates.setState(load()));

function keep(next: TemplateState): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch (error) {
    console.warn("The template could not be saved", error);
    return false;
  }
  useTemplates.setState(next);
  return true;
}

export const templateById = (id: string | null | undefined): BrandTemplate | undefined => useTemplates.getState().templates.find((t) => t.id === id);

/** Adds a template or replaces the one with its id. False when the browser has no room left. */
export function saveTemplate(template: BrandTemplate): boolean {
  const { templates, standard } = useTemplates.getState();
  return keep({ templates: [template, ...templates.filter((t) => t.id !== template.id)], standard });
}
export function removeTemplateById(id: string): void {
  const { templates, standard } = useTemplates.getState();
  keep({ templates: templates.filter((t) => t.id !== id), standard: standard === id ? null : standard });
}
export const setStandardTemplate = (id: string | null): void => void keep({ ...useTemplates.getState(), standard: id });

export const templateFile = (template: BrandTemplate): Promise<Blob> => packPreset("template", template);
/** Reads such a file, stores what is in it, and gives the template an id of its own. */
export async function readTemplateFile(file: Blob, id: string): Promise<BrandTemplate> {
  const template = await unpackPreset("template", BrandTemplateSchema, file);
  if (!template) throw new Error("That is not a template from Edith.");
  return { ...template, id, updatedAt: Date.now() };
}
