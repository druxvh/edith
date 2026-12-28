import { create } from "zustand";
import { z } from "zod";
import { uploadFile } from "@/lib/client/api";
import { BrandTemplateSchema, type BrandTemplate } from "@/types/template";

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
    const templates = stored.templates.flatMap((one) => { const parsed = BrandTemplateSchema.safeParse(one); return parsed.success ? [parsed.data] : []; });
    return { templates, standard: templates.some((t) => t.id === stored.standard) ? stored.standard : null };
  } catch {
    return { templates: [], standard: null };
  }
}

export const useTemplates = create<TemplateState>()(() => (typeof window === "undefined" ? { templates: [], standard: null } : load()));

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

/* ------------------------------------------------------------------ */
/* Files, to hand a template to someone else                            */
/* ------------------------------------------------------------------ */

const FileSchema = z.object({ edith: z.literal("template"), version: z.literal(1), template: BrandTemplateSchema, files: z.record(z.string(), z.string()) });
const OWN_MEDIA = /\/api\/media\/[\w.-]+/g;

/** Everything a template needs in one file, its logo and sounds included. */
export async function templateFile(template: BrandTemplate): Promise<Blob> {
  const files: Record<string, string> = {};
  for (const address of new Set(JSON.stringify(template).match(OWN_MEDIA) ?? [])) {
    const response = await fetch(address);
    if (!response.ok) continue;
    const blob = await response.blob();
    files[address] = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("A picture of the template could not be read."));
      reader.readAsDataURL(blob);
    });
  }
  return new Blob([JSON.stringify({ edith: "template", version: 1, template, files })], { type: "application/json" });
}

/** Reads such a file, stores what is in it, and gives the template an id of its own. */
export async function readTemplateFile(file: Blob, id: string): Promise<BrandTemplate> {
  const parsed = FileSchema.safeParse(await file.text().then(JSON.parse).catch(() => null));
  if (!parsed.success) throw new Error("That is not a template from Edith.");
  let text = JSON.stringify(parsed.data.template);
  for (const [address, data] of Object.entries(parsed.data.files)) {
    const blob = await (await fetch(data)).blob();
    const stored = await uploadFile(new File([blob], address.split("/").pop() ?? "file", { type: blob.type }));
    text = text.split(address).join(stored);
  }
  return { ...BrandTemplateSchema.parse(JSON.parse(text)), id, updatedAt: Date.now() };
}
