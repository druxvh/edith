import { normalizeWorkspaceModel, type WorkspaceImperativeHandle, type WorkspaceModel, type WorkspaceModelInput, type WorkspaceNodeInput } from "react-resizable-panels";
import { create } from "zustand";
import { z } from "zod";
import { LAYER_PLACES, type LayerPlace } from "@/lib/edl/layers";

/** Every panel of the studio. Any of them can be moved, floated, closed and brought back. */
export const PANELS = {
  monitor: "Preview",
  timeline: "Timeline",
  library: "Library",
  transcript: "Transcript",
  director: "AI Director",
  properties: "Properties",
  layers: "Layers",
  history: "History",
} as const;
export type PanelId = keyof typeof PANELS;
export const PANEL_IDS = Object.keys(PANELS) as PanelId[];

export type LayoutModel = WorkspaceModel<null, null>;
type Input = WorkspaceModelInput<null, null>;
type Node = WorkspaceNodeInput<null, null>;

/** Wide windows get three columns. Smaller ones keep the picture and timeline and stack the rest in tabs. */
export type Size = "wide" | "compact";

const tab = (id: PanelId) => ({ id, title: PANELS[id], data: null });
const tabs = (id: string, ids: PanelId[], options: Partial<Extract<Node, { type: "tabset" }>> = {}): Node => ({ type: "tabset", id, tabs: ids.map(tab), selectedId: ids[0], ...options });
const split = (orientation: "horizontal" | "vertical", children: Node[], options: { id?: string; size?: number | string } = {}): Node => ({ type: "split", orientation, children, ...options });
const model = (root: Node): Input => ({ version: 1, root });

const monitor = (size?: number | string) => tabs("center", ["monitor"], { size, minWidth: "240px", minHeight: "170px" });
const timeline = (size: number | string) => tabs("bottom", ["timeline"], { size, minHeight: "120px" });
const side = (id: string, ids: PanelId[], size: number | string) => tabs(id, ids, { size, minWidth: "216px", minHeight: "120px" });

export interface Workspace {
  id: string;
  name: string;
  description: string;
  wide: Input;
  compact: Input;
}
const EVERYTHING_ELSE: PanelId[] = ["library", "properties", "transcript", "director", "layers", "history"];

export const WORKSPACES: Workspace[] = [
  {
    id: "edit",
    name: "Edit",
    description: "Library, preview and properties over the timeline",
    wide: model(split("vertical", [split("horizontal", [side("left", ["library", "transcript", "director"], "356px"), monitor(), side("right", ["properties", "layers", "history"], "318px")], { id: "top" }), timeline("43%")])),
    compact: model(split("vertical", [split("horizontal", [side("left", EVERYTHING_ELSE, "37%"), monitor()], { id: "top" }), timeline("46%")])),
  },
  {
    id: "motion",
    name: "Motion",
    description: "More room for the library, layers and controls",
    wide: model(split("horizontal", [side("left", ["library", "transcript", "director"], "392px"), split("vertical", [monitor(), timeline("40%")], { id: "middle" }), split("vertical", [side("right", ["properties", "history"], "62%"), side("lower", ["layers"], "38%")], { id: "far", size: "336px" })])),
    compact: model(split("horizontal", [side("left", ["library", "properties", "layers", "history", "transcript", "director"], "42%"), split("vertical", [monitor(), timeline("44%")], { id: "middle" })])),
  },
  {
    id: "script",
    name: "Script",
    description: "Edit by reading: the transcript beside the preview",
    wide: model(split("vertical", [split("horizontal", [side("left", ["transcript", "director", "library"], "46%"), split("vertical", [monitor(), side("right", ["properties", "layers", "history"], "34%")], { id: "middle" })], { id: "top" }), timeline("26%")])),
    compact: model(split("vertical", [split("horizontal", [side("left", ["transcript", "director", "library", "properties", "layers", "history"], "48%"), monitor()], { id: "top" }), timeline("30%")])),
  },
  {
    id: "watch",
    name: "Watch",
    description: "A large preview with everything else tucked away",
    wide: model(split("vertical", [split("horizontal", [monitor(), side("right", ["properties", "library", "transcript", "director", "layers", "history"], "300px")], { id: "top" }), timeline("24%")])),
    compact: model(split("vertical", [monitor(), split("horizontal", [side("left", EVERYTHING_ELSE, "38%"), tabs("bottom", ["timeline"], { minHeight: "120px" })], { id: "lower", size: "38%" })])),
  },
];

const KEY = "edith:layout:v1";
const StoredSchema = z.object({
  active: z.string().default("edit"),
  wide: z.unknown().optional(),
  compact: z.unknown().optional(),
  saved: z.array(z.object({ id: z.string(), name: z.string(), wide: z.unknown(), compact: z.unknown() })).default([]),
  /** Width of the layer names in the timeline. */
  headers: z.number().min(44).max(320).default(172),
  /** Plays the moment around something that was just added, so its effect is seen at once. */
  autoPreview: z.boolean().default(true),
  /** How tall the rows of the timeline are, unless one was given a height of its own. */
  rows: z.enum(["small", "medium", "large"]).catch("medium").default("medium"),
  /** Where the next new layer goes. */
  layerPlace: z.enum(LAYER_PLACES).catch("front").default("front"),
});
export type RowSize = "small" | "medium" | "large";

interface SavedWorkspace {
  id: string;
  name: string;
  wide: LayoutModel | null;
  compact: LayoutModel | null;
}
interface LayoutState {
  active: string;
  /** The arrangement in use for each size, or null for the one that ships with the active workspace. */
  wide: LayoutModel | null;
  compact: LayoutModel | null;
  saved: SavedWorkspace[];
  headers: number;
  autoPreview: boolean;
  rows: RowSize;
  layerPlace: LayerPlace;
  /** Changes when a whole arrangement is replaced, which rebuilds the bench. */
  version: number;
}

/**
 * A layout that lost a panel's data, or came from a newer version, falls back to the built-in one.
 * Nothing folds away: a click on the open tab would make a whole side of the editor vanish.
 */
function readModel(value: unknown): LayoutModel | null {
  if (!value) return null;
  try {
    const unfolded: unknown = JSON.parse(JSON.stringify(value, (key, v: unknown) => (key === "collapsible" || key === "collapsed" ? undefined : v)));
    return normalizeWorkspaceModel<null, null>(unfolded, { mapTab: (found) => (found.id in PANELS ? { ...tab(found.id as PanelId) } : null) });
  } catch {
    return null;
  }
}

function load(): LayoutState {
  let raw: unknown = {};
  try {
    raw = JSON.parse((typeof window === "undefined" ? null : localStorage.getItem(KEY)) ?? "{}");
  } catch {
    // An unreadable layout is not worth stopping for.
  }
  const stored = StoredSchema.safeParse(raw).data ?? StoredSchema.parse({});
  return { ...stored, wide: readModel(stored.wide), compact: readModel(stored.compact), saved: stored.saved.map((s) => ({ ...s, wide: readModel(s.wide), compact: readModel(s.compact) })), version: 0 };
}

export const useLayout = create<LayoutState>()(() => load());

function change(patch: Partial<LayoutState>): void {
  useLayout.setState(patch);
  const { version: _version, ...stored } = useLayout.getState();
  try {
    localStorage.setItem(KEY, JSON.stringify(stored));
  } catch (error) {
    console.warn("The layout could not be saved", error);
  }
}

export const setPreference = (patch: Partial<Pick<LayoutState, "headers" | "autoPreview" | "rows" | "layerPlace">>) => change(patch);
export const keepModel = (size: Size, next: LayoutModel) => change({ [size]: next });

/** What to show for a size: the arrangement in use, else the active workspace's own. */
export function startingModel(size: Size): Input {
  const { active, saved, ...state } = useLayout.getState();
  return state[size] ?? saved.find((s) => s.id === active)?.[size] ?? (WORKSPACES.find((w) => w.id === active) ?? WORKSPACES[0])[size];
}

const rebuilt = () => useLayout.getState().version + 1;
export function openWorkspace(id: string): void {
  const saved = useLayout.getState().saved.find((s) => s.id === id);
  change({ active: id, wide: saved?.wide ?? null, compact: saved?.compact ?? null, version: rebuilt() });
}
export const resetWorkspace = () => openWorkspace(useLayout.getState().active);

export function saveWorkspace(name: string, id: string): void {
  const { saved, wide, compact } = useLayout.getState();
  const size: Size = handle?.size ?? "wide";
  const now = handle?.api.getModel() ?? null;
  const models = { wide, compact, ...(now && { [size]: now }) };
  change({ saved: [...saved.filter((s) => s.name !== name), { id, name, ...models }], active: id, ...models });
}
export function deleteWorkspace(id: string): void {
  const { saved, active } = useLayout.getState();
  change({ saved: saved.filter((s) => s.id !== id), ...(active === id && { active: "edit" }) });
}

/* ------------------------------------------------------------------ */
/* The live bench                                                      */
/* ------------------------------------------------------------------ */

let handle: { api: WorkspaceImperativeHandle<null, null>; size: Size } | null = null;
export function attachWorkspace(api: WorkspaceImperativeHandle<null, null> | null, size: Size): void {
  handle = api ? { api, size } : null;
}

type AnyNode = LayoutModel["root"];
const tabsets = (node: AnyNode): Extract<AnyNode, { type: "tabset" }>[] => (node.type === "tabset" ? [node] : node.children.flatMap(tabsets));
export const openPanels = (layout: LayoutModel): Set<PanelId> => new Set([...tabsets(layout.root), ...(layout.floating ?? [])].flatMap((set) => set.tabs.map((t) => t.id as PanelId)));

/** On phones there is no bench. The panels open as a sheet instead, one at a time. */
export const useSheet = create<{ panel: PanelId | null }>()(() => ({ panel: null }));

/** Brings a panel to the front, opening it again if it was closed. */
export function showPanel(id: PanelId): void {
  if (!handle) {
    if (id !== "monitor" && id !== "timeline") useSheet.setState({ panel: id });
    return;
  }
  const layout = handle.api.getModel();
  if (openPanels(layout).has(id)) {
    handle.api.selectTab(id);
    return;
  }
  // Back beside the panels it normally shares a place with, or failing that, any that is not the picture.
  const shipped = (WORKSPACES.find((w) => w.id === useLayout.getState().active) ?? WORKSPACES[0])[handle.size] as LayoutModel;
  const company = tabsets(shipped.root).find((set) => set.tabs.some((t) => t.id === id))?.tabs.map((t) => t.id) ?? [];
  const places = tabsets(layout.root);
  const home = places.find((set) => set.tabs.some((t) => company.includes(t.id))) ?? places.find((set) => set.tabs.some((t) => t.id !== "monitor" && t.id !== "timeline"));
  handle.api.addTab(tab(id), home ? { tabsetId: home.id } : { target: { edge: id === "timeline" ? "bottom" : "left" }, size: "300px" });
}
export function togglePanel(id: PanelId): void {
  if (handle && openPanels(handle.api.getModel()).has(id)) handle.api.closeTab(id);
  else showPanel(id);
}
/** Whether a panel can be seen right now, not just whether it is open. */
export function isPanelShown(id: PanelId): boolean {
  if (!handle) return useSheet.getState().panel === id;
  const layout = handle.api.getModel();
  return [...tabsets(layout.root), ...(layout.floating ?? [])].some((set) => set.selectedId === id);
}
/** The panel that shares a place with another, so it can be put back after a detour. */
export function neighbourOf(id: PanelId): PanelId | null {
  if (!handle) return null;
  const set = tabsets(handle.api.getModel().root).find((s) => s.tabs.some((t) => t.id === id));
  return set && set.selectedId !== id ? ((set.selectedId as PanelId | undefined) ?? null) : null;
}
export const floatPanel = (id: PanelId) => handle?.api.floatTab(id, { width: 340, height: 420 });
