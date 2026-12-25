"use client";

import { Check, ChevronDown, Download, Redo2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ExportDialog } from "@/components/editor/export-dialog";
import { IconButton } from "@/components/editor/icon-button";
import { motionName, SpringCurve, Swatches } from "@/components/preset-details";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { aspectOf, setAspect, type AspectRatio } from "@/lib/edl/edit";
import { cn } from "@/lib/utils";
import { getPreset, PRESETS } from "@/remotion/presets";
import { editProject, redo, undo, useHistory, useProjectStore } from "@/store/project-store";
import { PresetIdSchema } from "@/types/timeline";
import { DropdownMenu as DropdownMenuPrimitive } from "radix-ui";

export function TopBar() {
  const title = useProjectStore((state) => state.project!.title);
  const aspect = useProjectStore((state) => aspectOf(state.project!));
  const canUndo = useHistory((history) => history.pastStates.length > 0);
  const canRedo = useHistory((history) => history.futureStates.length > 0);
  const [exporting, setExporting] = useState(false);

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b bg-panel px-3 max-md:h-auto max-md:flex-wrap max-md:py-2">
      <Link
        href="/"
        className="rounded-md px-1.5 font-display text-xl tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label="Edith, back to start"
      >
        Edith
      </Link>
      <span className="h-4 w-px bg-border" aria-hidden="true" />
      <input
        value={title}
        aria-label="Project title"
        maxLength={80}
        spellCheck={false}
        onChange={(event) => {
          const next = event.target.value;
          editProject((project) => ({ ...project, title: next }), { mergeKey: "title" });
        }}
        onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
        className="h-7 min-w-24 flex-1 truncate rounded-md bg-transparent px-1.5 text-sm outline-none [field-sizing:content] hover:bg-muted focus:bg-muted focus-visible:ring-2 focus-visible:ring-ring md:max-w-72 md:flex-none"
      />

      <div className="ml-auto flex items-center gap-1.5 max-md:w-full">
        <IconButton label="Undo" shortcut="⌘Z" onClick={undo} disabled={!canUndo}><Undo2 /></IconButton>
        <IconButton label="Redo" shortcut="⇧⌘Z" onClick={redo} disabled={!canRedo}><Redo2 /></IconButton>
        <span className="mx-1 h-4 w-px bg-border max-md:hidden" aria-hidden="true" />
        <PresetSwitcher />
        <ToggleGroup
          type="single"
          value={aspect}
          onValueChange={(value) => value && editProject((project) => setAspect(project, value as AspectRatio))}
          spacing={0}
          size="sm"
          variant="outline"
          aria-label="Aspect ratio"
        >
          {(["16:9", "9:16"] as const).map((ratio) => (
            <ToggleGroupItem key={ratio} value={ratio} aria-label={ratio === "16:9" ? "Landscape 16:9" : "Portrait 9:16"} className="gap-1.5 tabular">
              <span
                aria-hidden="true"
                className={cn("rounded-[2px] border border-current max-sm:hidden", ratio === "16:9" ? "h-2 w-3.5" : "h-3.5 w-2")}
              />
              {ratio}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Button size="sm" className="ml-1 px-3 max-md:ml-auto" onClick={() => setExporting(true)}>
          <Download aria-hidden="true" />
          Export
        </Button>
      </div>
      <ExportDialog open={exporting} onOpenChange={setExporting} />
    </header>
  );
}

function PresetSwitcher() {
  const activePresetId = useProjectStore((state) => state.project!.activePresetId);
  const active = getPreset(activePresetId);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2 pr-2" aria-label={`Look: ${active.name}`}>
          <Swatches preset={active} className="h-3.5 w-8" />
          <span className="max-lg:hidden">{active.name}</span>
          <ChevronDown className="opacity-60" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuRadioGroup
          value={activePresetId}
          onValueChange={(value) => {
            const id = PresetIdSchema.parse(value);
            editProject((project) => ({ ...project, activePresetId: id }));
          }}
        >
          {PRESETS.map((preset) => (
            <DropdownMenuPrimitive.RadioItem
              key={preset.id}
              value={preset.id}
              // Keep the menu open so looks can be compared against the live preview.
              onSelect={(event) => event.preventDefault()}
              className="flex cursor-pointer items-center gap-3 rounded-md p-2 outline-none focus:bg-accent"
            >
              <span
                className="flex h-10 w-14 shrink-0 items-center justify-center rounded-[5px] text-xl leading-none ring-1 ring-white/15"
                style={{
                  background: preset.palette.background,
                  color: preset.palette.text,
                  fontFamily: preset.fonts.heading,
                  fontWeight: preset.fonts.headingWeight,
                }}
                aria-hidden="true"
              >
                A<span style={{ color: preset.palette.accent }}>a</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{preset.name}</span>
                <span className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                  {preset.fonts.heading}
                  <SpringCurve preset={preset} className="h-4 w-9" />
                  <span className="sr-only">{motionName(preset)} motion</span>
                </span>
              </span>
              <span className="flex size-4 items-center justify-center">
                <DropdownMenuPrimitive.ItemIndicator><Check className="size-4" /></DropdownMenuPrimitive.ItemIndicator>
              </span>
            </DropdownMenuPrimitive.RadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
