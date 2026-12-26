import type { KeyboardEvent } from "react";
import { shiftLayer } from "@/components/studio/actions";
import { showPanel, type PanelId } from "@/store/layout-store";
import { select } from "@/store/ui-store";

/** Moving between the parts of the editor without a pointer. */

const panelElement = (id: PanelId) => document.querySelector<HTMLElement>(`[data-bench-panel="${id}"]`);

/** Shows a panel and puts the keyboard at its beginning. */
export function focusPanel(id: PanelId): void {
  showPanel(id);
  // A panel that was closed is drawn first.
  requestAnimationFrame(() => requestAnimationFrame(() => panelElement(id)?.focus()));
}

/** To the next or previous panel that is on screen, in the order they are laid out. */
export function cyclePanels(by: 1 | -1): void {
  const panels = [...document.querySelectorAll<HTMLElement>("[data-bench-panel]")].filter((panel) => panel.offsetParent !== null);
  if (panels.length === 0) return;
  const now = panels.findIndex((panel) => panel.contains(document.activeElement));
  panels[(now === -1 ? (by > 0 ? 0 : panels.length - 1) : now + by + panels.length) % panels.length].focus();
}

/** The one item of the timeline that Tab stops at. */
export function focusTimelineItem(): void {
  showPanel("timeline");
  requestAnimationFrame(() => (document.querySelector<HTMLElement>('[data-block][tabindex="0"]') ?? document.querySelector<HTMLElement>("[data-block]"))?.focus());
}

/* ------------------------------------------------------------------ */
/* Inside the timeline                                                 */
/* ------------------------------------------------------------------ */

const middle = (element: Element) => { const box = element.getBoundingClientRect(); return box.left + box.width / 2; };

/** Items row by row, each in order of time. Transitions count as a row of their own above the clips. */
function rowsOfItems(root: ParentNode): HTMLElement[][] {
  const rows: HTMLElement[][] = [];
  for (const row of root.querySelectorAll<HTMLElement>("[data-layer]")) {
    const items = [...row.querySelectorAll<HTMLElement>("[data-block]")];
    const [transitions, others] = [items.filter((item) => item.dataset.block!.startsWith("transition:")), items.filter((item) => !item.dataset.block!.startsWith("transition:"))];
    for (const group of [transitions, others]) if (group.length > 0) rows.push(group.sort((a, b) => a.offsetLeft - b.offsetLeft));
  }
  return rows;
}

/** Where an arrow key leads from an item: along its row, or to the closest one on the next row. Undefined for other keys. */
export function itemTowards(root: ParentNode, from: HTMLElement, key: string): HTMLElement | null | undefined {
  const rows = rowsOfItems(root);
  const y = rows.findIndex((row) => row.includes(from));
  if (y === -1) return null;
  const row = rows[y];
  const x = row.indexOf(from);
  switch (key) {
    case "ArrowLeft":
      return row[x - 1] ?? null;
    case "ArrowRight":
      return row[x + 1] ?? null;
    case "Home":
      return row[0];
    case "End":
      return row.at(-1);
    case "ArrowUp":
    case "ArrowDown": {
      const next = rows[y + (key === "ArrowUp" ? -1 : 1)];
      if (!next) return null;
      const here = middle(from);
      return next.reduce((best, item) => (Math.abs(middle(item) - here) < Math.abs(middle(best) - here) ? item : best));
    }
    default:
      return undefined;
  }
}

/** Opens the menu a right-click would, next to the element itself. */
export function openMenuAt(element: HTMLElement): void {
  const box = element.getBoundingClientRect();
  element.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: Math.min(box.right, Math.max(box.left, 0) + 24), clientY: box.bottom - 4 }));
}
export const isMenuKey = (event: { key: string; shiftKey: boolean }) => event.key === "ContextMenu" || (event.shiftKey && event.key === "F10");

/** The keys a layer's name answers to, on the timeline and in the Layers panel. `all` finds its neighbours. */
export function onLayerKey(event: KeyboardEvent<HTMLElement>, id: string, all: string): void {
  if (event.target !== event.currentTarget) return;
  const step = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
  if (isMenuKey(event)) openMenuAt(event.currentTarget);
  else if (event.key === "Enter") select({ track: "layer", id });
  else if (step && event.altKey) {
    select({ track: "layer", id });
    shiftLayer(id, step as 1 | -1);
  } else if (step) {
    const names = [...document.querySelectorAll<HTMLElement>(all)];
    names[names.indexOf(event.currentTarget) + step]?.focus();
  } else return;
  event.preventDefault();
}
