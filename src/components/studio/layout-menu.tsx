"use client";

import { Check, LayoutPanelLeft, PictureInPicture2, RotateCcw, Save, Trash2 } from "lucide-react";
import { useState } from "react";
import { newId } from "@/components/studio/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { deleteWorkspace, floatPanel, openPanels, openWorkspace, PANEL_IDS, PANELS, resetWorkspace, saveWorkspace, startingModel, togglePanel, useLayout, WORKSPACES, type LayoutModel, type Size } from "@/store/layout-store";

/** Where everything sits: ready-made arrangements, your own, and which panels are open. */
export function LayoutMenu({ size }: { size: Size }) {
  const active = useLayout((state) => state.active);
  const saved = useLayout((state) => state.saved);
  const current = useLayout((state) => state[size]);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const open = openPanels((current ?? startingModel(size)) as LayoutModel);
  const label = [...WORKSPACES, ...saved].find((w) => w.id === active)?.name ?? "Edit";
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="gap-1.5 px-2 font-normal" title="Arrange the panels"><LayoutPanelLeft aria-hidden="true" /><span className="max-md:sr-only">Layout: {label}</span></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Arrangements</DropdownMenuLabel>
          {WORKSPACES.map((w) => (
            <DropdownMenuItem key={w.id} onSelect={() => openWorkspace(w.id)} className="items-start">
              <Check className={active === w.id ? "mt-0.5" : "mt-0.5 opacity-0"} />
              <span><span className="block">{w.name}</span><span className="block text-xs text-muted-foreground">{w.description}</span></span>
            </DropdownMenuItem>
          ))}
          {saved.map((w) => (
            <DropdownMenuSub key={w.id}>
              <DropdownMenuSubTrigger><Check className={active === w.id ? "" : "opacity-0"} />{w.name}</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuItem onSelect={() => openWorkspace(w.id)}><Check />Use it</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => deleteWorkspace(w.id)}><Trash2 />Delete</DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => { setName(""); setNaming(true); }}><Save />Save this arrangement</DropdownMenuItem>
          <DropdownMenuItem onSelect={resetWorkspace}><RotateCcw />Put everything back</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Panels</DropdownMenuLabel>
          {PANEL_IDS.map((id) => <DropdownMenuCheckboxItem key={id} checked={open.has(id)} onCheckedChange={() => togglePanel(id)} onSelect={(event) => event.preventDefault()}>{PANELS[id]}</DropdownMenuCheckboxItem>)}
          <DropdownMenuSub>
            <DropdownMenuSubTrigger><PictureInPicture2 />Float a panel</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>{PANEL_IDS.map((id) => <DropdownMenuItem key={id} disabled={!open.has(id)} onSelect={() => floatPanel(id)}>{PANELS[id]}</DropdownMenuItem>)}</DropdownMenuSubContent>
          </DropdownMenuSub>
          <p className="px-2 py-1.5 text-xs text-pretty text-muted-foreground">Drag a tab to move its panel. Drag the gaps between panels to resize them.</p>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={naming} onOpenChange={setNaming}>
        <DialogContent className="sm:max-w-sm">
          <DialogTitle>Save this arrangement</DialogTitle>
          <DialogDescription>It keeps where every panel is and how large. Pick it again from the Layout menu.</DialogDescription>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!name.trim()) return;
              saveWorkspace(name.trim(), newId("layout"));
              setNaming(false);
            }}
          >
            <Input autoFocus value={name} onChange={(event) => setName(event.target.value)} aria-label="Name" placeholder="My layout" maxLength={40} />
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setNaming(false)}>Cancel</Button>
              <Button type="submit" disabled={!name.trim()}>Save</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
