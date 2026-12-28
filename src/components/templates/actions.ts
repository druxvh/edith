import { toast } from "sonner";
import { downloadBlob, fileSlug } from "@/components/export/still";
import { applyTemplate, factsFor, removeTemplate } from "@/lib/template/apply";
import { collectTemplate } from "@/lib/template/collect";
import { fromStarter, STARTERS } from "@/lib/template/starters";
import { newId } from "@/lib/utils";
import { editProject, useProjectStore } from "@/store/project-store";
import { readTemplateFile, removeTemplateById, saveTemplate, setStandardTemplate, templateById, templateFile } from "@/store/template-store";
import { setUi } from "@/store/ui-store";
import type { BrandTemplate } from "@/types/template";

/** Commands for brand templates, shared by Home, the library and the template window. */

export const editTemplate = (template: BrandTemplate | null) => setUi({ template });

/** Opens a new template to be filled in. It is only kept once it is saved. */
export const newTemplate = () => editTemplate(fromStarter(STARTERS[0], newId("template"), Date.now(), { show: "", logo: "" }));

export function putTemplateOn(template: BrandTemplate): void {
  const before = useProjectStore.getState().project;
  if (!before) return;
  editProject((p) => applyTemplate(p, template, factsFor(template, p, new Date()), newId), { label: `Put on the template “${template.name}”` });
  const names = useProjectStore.getState().project!.overlays.filter((o) => o.template && o.type === "lower_third").length;
  const nameless = template.names && names === 0 && (before.speakers?.length ?? 0) > 1;
  toast.success(`“${template.name}” is on this video`, { description: nameless ? "Name the speakers in the transcript, then put it on again to get their name straps." : "Everything it added can be changed on the timeline." });
}

export const takeTemplateOff = () => editProject(removeTemplate, { label: "Took the template off" });

/** The template a video wears, if it still exists. */
export const templateOn = (project: { overlays: { template?: string }[]; aRollSegments: { template?: string }[] } | null): string | undefined => project?.aRollSegments.find((s) => s.template)?.template ?? project?.overlays.find((o) => o.template)?.template;

/** Makes a template from the open video, and opens it to be named and checked. */
export function templateFromVideo(): void {
  const { project } = useProjectStore.getState();
  if (!project) return;
  const known = templateById(templateOn(project));
  editTemplate(collectTemplate(project, { id: newId("template"), name: known ? `${known.name}, changed` : project.title.slice(0, 48) || "My template", now: Date.now(), known }));
}

export function copyTemplate(template: BrandTemplate): void {
  if (!saveTemplate({ ...template, id: newId("template"), name: `${template.name} copy`.slice(0, 60), updatedAt: Date.now() })) toast.error("The browser has no room left for another template.");
}

export async function exportTemplate(template: BrandTemplate): Promise<void> {
  try {
    downloadBlob(await templateFile(template), `${fileSlug(template.name)}.edith-template.json`);
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "The template could not be saved to a file.");
  }
}

export async function importTemplate(file: File): Promise<void> {
  const waiting = toast.loading("Reading the template");
  try {
    const template = await readTemplateFile(file, newId("template"));
    if (!saveTemplate(template)) throw new Error("The browser has no room left for another template.");
    toast.success(`Added “${template.name}”`, { id: waiting });
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "That template could not be read.", { id: waiting });
  }
}

export { removeTemplateById, setStandardTemplate };
