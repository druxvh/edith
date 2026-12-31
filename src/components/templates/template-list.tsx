"use client";

import { Copy, Download, FileUp, Pencil, Plus, Save, Star } from "lucide-react";
import { useRef } from "react";
import { CardList } from "@/components/shell/card-list";
import { copyTemplate, editTemplate, exportTemplate, importTemplate, newTemplate, removeTemplateById, setStandardTemplate, templateFromVideo } from "@/components/templates/actions";
import { TemplateFace } from "@/components/templates/template-face";
import { Button } from "@/components/ui/button";
import { templateParts } from "@/lib/template/collect";
import { useTemplates } from "@/store/template-store";
import type { BrandTemplate } from "@/types/template";

/** Someone's templates as cards. */
export function TemplateList({ onUse, use, wearing, className }: { onUse: (template: BrandTemplate) => void; /** What a click does, in a word or two. */ use: string; /** The one the open video wears. */ wearing?: string; className?: string }) {
  const templates = useTemplates((state) => state.templates);
  const standard = useTemplates((state) => state.standard);
  return (
    <CardList
      items={templates}
      face={(template, look) => <TemplateFace template={template} className={look} />}
      detail={(template) => `${standard === template.id ? "For new videos. " : ""}${templateParts(template).slice(0, 3).join(", ")}`}
      use={use}
      onUse={onUse}
      current={wearing}
      actions={(template) => [
        { label: "Change it", icon: Pencil, run: () => editTemplate(template) },
        { label: standard === template.id ? "Do not start new videos with it" : "Start new videos with it", icon: Star, run: () => setStandardTemplate(standard === template.id ? null : template.id) },
        { label: "Duplicate", icon: Copy, run: () => copyTemplate(template) },
        { label: "Save to a file", icon: Download, run: () => void exportTemplate(template) },
      ]}
      onRemove={removeTemplateById}
      removal="Videos that already wear it keep everything it added. The template itself cannot be brought back, unless you saved it to a file."
      className={className}
    />
  );
}

/** Ways to get a template: a new one, one made from the open video, or one from a file. */
export function TemplateButtons({ fromVideo }: { fromVideo?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-wrap gap-1.5">
      <Button variant="secondary" size="sm" onClick={newTemplate}><Plus aria-hidden="true" />New template</Button>
      {fromVideo ? <Button variant="secondary" size="sm" onClick={templateFromVideo}><Save aria-hidden="true" />Save this video as one</Button> : null}
      <Button variant="ghost" size="sm" onClick={() => input.current?.click()}><FileUp aria-hidden="true" />From a file</Button>
      <input ref={input} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-label="Choose a template file" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void importTemplate(file); }} />
    </div>
  );
}
