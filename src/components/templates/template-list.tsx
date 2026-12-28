"use client";

import { Copy, Download, Ellipsis, FileUp, Pencil, Plus, Save, Star, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { copyTemplate, editTemplate, exportTemplate, importTemplate, newTemplate, removeTemplateById, setStandardTemplate, templateFromVideo } from "@/components/templates/actions";
import { TemplateFace } from "@/components/templates/template-face";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { templateParts } from "@/lib/template/collect";
import { cn } from "@/lib/utils";
import { useTemplates } from "@/store/template-store";
import type { BrandTemplate } from "@/types/template";

/** Someone's templates as cards. What a click does depends on where they are shown. */
export function TemplateList({ onUse, use, wearing, className }: { onUse: (template: BrandTemplate) => void; /** What a click does, in a word or two. */ use: string; /** The one the open video wears. */ wearing?: string; className?: string }) {
  const templates = useTemplates((state) => state.templates);
  const standard = useTemplates((state) => state.standard);
  const [removing, setRemoving] = useState<BrandTemplate | null>(null);
  return (
    <>
      <ul className={cn("grid gap-x-3 gap-y-4", className)}>
        {templates.map((template) => (
          <li key={template.id} className="group/template relative min-w-0">
            <TemplateFace template={template} className={cn("aspect-video rounded-xl ring-1 ring-white/12 transition-shadow group-hover/template:ring-white/55", wearing === template.id && "ring-2 ring-white")} />
            <div className="mt-2 flex items-start gap-1 pl-0.5">
              <span className="min-w-0 flex-1">
                <button type="button" onClick={() => onUse(template)} className="block w-full truncate text-left font-medium text-white outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring"><span className="sr-only">{use}: </span>{template.name}</button>
                <span className="block text-xs text-pretty text-muted-foreground">{standard === template.id ? "For new videos. " : ""}{templateParts(template).slice(0, 3).join(", ")}</span>
              </span>
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={`More for ${template.name}`} className="relative z-10 text-muted-foreground"><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem onSelect={() => editTemplate(template)}><Pencil aria-hidden="true" />Change it</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setStandardTemplate(standard === template.id ? null : template.id)}><Star aria-hidden="true" />{standard === template.id ? "Do not start new videos with it" : "Start new videos with it"}</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => copyTemplate(template)}><Copy aria-hidden="true" />Duplicate</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void exportTemplate(template)}><Download aria-hidden="true" />Save to a file</DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(template)}><Trash2 aria-hidden="true" />Delete</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </li>
        ))}
      </ul>
      <Dialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <DialogContent showCloseButton={false} className="gap-3 p-5 sm:max-w-sm">
          <DialogTitle>Delete “{removing?.name}”?</DialogTitle>
          <DialogDescription>Videos that already wear it keep everything it added. The template itself cannot be brought back, unless you saved it to a file.</DialogDescription>
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRemoving(null)}>Keep</Button>
            <Button variant="destructive" onClick={() => { if (removing) removeTemplateById(removing.id); setRemoving(null); }}>Delete</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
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
