import { useComfort } from "@/store/comfort-store";

/**
 * Every shortcut of the editor in one list: what it is called, which keys it ships with and
 * where it stands on the help page. What each one does is in use-shortcuts.ts. People can give
 * any of them other keys, or none.
 */
export const SHORTCUT_GROUPS = ["Find anything", "Playback", "Tools", "Editing", "Selected item", "Timeline", "Getting around"] as const;
interface Shortcut {
  group: (typeof SHORTCUT_GROUPS)[number];
  what: string;
  keys: string[];
}
const define = <const T extends Record<string, Shortcut>>(list: T) => list;

export const SHORTCUTS = define({
  commands: { group: "Find anything", what: "Every command, graphic and transition by name", keys: ["/"] },
  shortcuts: { group: "Find anything", what: "This list", keys: ["?"] },
  describe: { group: "Find anything", what: "Say what is on screen now", keys: ["I"] },

  play: { group: "Playback", what: "Play or pause", keys: ["Space", "K"] },
  forward: { group: "Playback", what: "Play", keys: ["L"] },
  backSecond: { group: "Playback", what: "Jump back a second", keys: ["J"] },
  frameBack: { group: "Playback", what: "Back one frame", keys: ["ArrowLeft"] },
  frameOn: { group: "Playback", what: "Forward one frame", keys: ["ArrowRight"] },
  tenBack: { group: "Playback", what: "Back ten frames", keys: ["Shift+ArrowLeft"] },
  tenOn: { group: "Playback", what: "Forward ten frames", keys: ["Shift+ArrowRight"] },
  previousCut: { group: "Playback", what: "Previous cut", keys: ["ArrowUp"] },
  nextCut: { group: "Playback", what: "Next cut", keys: ["ArrowDown"] },
  start: { group: "Playback", what: "Go to the start", keys: ["Home"] },
  end: { group: "Playback", what: "Go to the end", keys: ["End"] },

  select: { group: "Tools", what: "Select and move", keys: ["V"] },
  razor: { group: "Tools", what: "Razor", keys: ["C"] },
  text: { group: "Tools", what: "Add text", keys: ["T"] },
  snapping: { group: "Tools", what: "Snapping on or off", keys: ["S"] },
  marker: { group: "Tools", what: "Add or remove a marker", keys: ["M"] },
  chapter: { group: "Tools", what: "Start a chapter", keys: ["Shift+M"] },
  layer: { group: "Tools", what: "Add a layer", keys: ["N"] },
  escape: { group: "Tools", what: "Back to selecting, then select nothing", keys: ["Escape"] },

  undo: { group: "Editing", what: "Undo", keys: ["Mod+Z"] },
  redo: { group: "Editing", what: "Redo", keys: ["Mod+Shift+Z", "Mod+Y"] },
  split: { group: "Editing", what: "Split at the playhead", keys: ["Mod+K"] },
  trimStart: { group: "Editing", what: "Trim the clip’s start to the playhead", keys: ["Q"] },
  trimEnd: { group: "Editing", what: "Trim the clip’s end to the playhead", keys: ["W"] },
  blank: { group: "Editing", what: "Add a blank clip at the playhead", keys: ["B"] },
  freeze: { group: "Editing", what: "Hold the picture still at the playhead", keys: ["H"] },
  delete: { group: "Editing", what: "Delete the selection", keys: ["Backspace", "Delete"] },
  copy: { group: "Editing", what: "Copy", keys: ["Mod+C"] },
  paste: { group: "Editing", what: "Paste at the playhead", keys: ["Mod+V"] },
  duplicate: { group: "Editing", what: "Duplicate", keys: ["Mod+D"] },
  selectAll: { group: "Editing", what: "Select every graphic and sound", keys: ["Mod+A"] },
  rename: { group: "Editing", what: "Rename the selected layer", keys: ["F2"] },

  earlier: { group: "Selected item", what: "Move it a frame earlier", keys: ["Alt+ArrowLeft"] },
  later: { group: "Selected item", what: "Move it a frame later", keys: ["Alt+ArrowRight"] },
  muchEarlier: { group: "Selected item", what: "Move it ten frames earlier", keys: ["Alt+Shift+ArrowLeft"] },
  muchLater: { group: "Selected item", what: "Move it ten frames later", keys: ["Alt+Shift+ArrowRight"] },
  layerUp: { group: "Selected item", what: "Move it to the layer above", keys: ["Alt+ArrowUp"] },
  layerDown: { group: "Selected item", what: "Move it to the layer below", keys: ["Alt+ArrowDown"] },
  startHere: { group: "Selected item", what: "Start it at the playhead", keys: ["["] },
  endHere: { group: "Selected item", what: "End it at the playhead", keys: ["]"] },
  shorter: { group: "Selected item", what: "Make it a frame shorter", keys: [","] },
  longer: { group: "Selected item", what: "Make it a frame longer", keys: ["."] },
  muchShorter: { group: "Selected item", what: "Make it ten frames shorter", keys: ["<"] },
  muchLonger: { group: "Selected item", what: "Make it ten frames longer", keys: [">"] },

  zoomIn: { group: "Timeline", what: "Zoom in", keys: ["+", "="] },
  zoomOut: { group: "Timeline", what: "Zoom out", keys: ["-"] },
  zoomFit: { group: "Timeline", what: "Show the whole video", keys: ["\\"] },

  nextPanel: { group: "Getting around", what: "Next panel", keys: ["F6"] },
  previousPanel: { group: "Getting around", what: "Previous panel", keys: ["Shift+F6"] },
  toTimeline: { group: "Getting around", what: "Go to the timeline’s items", keys: ["G"] },
});
export type ActionId = keyof typeof SHORTCUTS;
export const ACTION_IDS = Object.keys(SHORTCUTS) as ActionId[];

/** Things done with the pointer, or with keys that keep their usual meaning. They stand on the help page and cannot be changed. */
export const GESTURES: { title: string; keys: [keys: string, what: string][] }[] = [
  { title: "On a timeline item, by keyboard", keys: [["← →", "The item before or after it"], ["↑ ↓", "The nearest item on the next layer"], ["Home, End", "First or last on its layer"], ["Enter", "Select it"], ["Shift Enter", "Add it to the selection"], ["Shift F10", "Its menu"]] },
  { title: "On a layer’s name, by keyboard", keys: [["↑ ↓", "Another layer"], ["Enter", "Select it"], ["Alt ↑ ↓", "Move the layer"], ["Tab", "Its switches"], ["Shift F10", "Its menu"]] },
  { title: "On the picture", keys: [["Click", "Select a graphic"], ["Drag", "Move it straight away"], ["← ↑ → ↓", "Nudge it, after clicking the picture"], ["Shift", "Keep to one direction, or bigger nudges"], ["Alt", "Stop it lining up with things"], ["Double-click", "Change the words"]] },
  { title: "On the timeline, by pointer", keys: [["⌘ scroll", "Zoom at the pointer"], ["Middle-drag", "Pan"], ["Drag empty space", "Select with a box"], ["Shift-click", "Add to the selection"], ["Alt-drag an item", "Drag a copy"]] },
  { title: "Numbers", keys: [["Drag", "Change a blue value"], ["Shift, Alt", "Faster, finer"], ["Click", "Type a value"]] },
];

/* ------------------------------------------------------------------ */
/* Keys                                                                */
/* ------------------------------------------------------------------ */

const isMac = typeof navigator !== "undefined" && /mac|iphone|ipad/i.test(navigator.platform);
const CODES: Record<string, string> = { BracketLeft: "[", BracketRight: "]", Comma: ",", Period: ".", Slash: "/", Backslash: "\\", Minus: "-", Equal: "=", Semicolon: ";", Quote: "'", Backquote: "`" };
const keyFromCode = (code: string): string | undefined => /^Key([A-Z])$/.exec(code)?.[1] ?? /^Digit(\d)$/.exec(code)?.[1] ?? CODES[code];

/** What was pressed, written the way shortcuts are stored: "Mod+Shift+Z", "Alt+ArrowLeft", "?". Null for a modifier on its own. */
export function comboOf(event: Pick<KeyboardEvent, "key" | "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">): string | null {
  if (["Shift", "Meta", "Control", "Alt", "CapsLock", "Tab", "Unidentified"].includes(event.key)) return null;
  // With Alt held a Mac types another character altogether, so the key itself is asked instead.
  const pressed = (event.altKey ? keyFromCode(event.code) : undefined) ?? (event.key === "Dead" ? keyFromCode(event.code) : undefined) ?? event.key;
  const letter = /^[a-z]$/i.test(pressed);
  const key = pressed === " " ? "Space" : letter ? pressed.toUpperCase() : pressed;
  // "?" and "+" already are what Shift made of another key.
  const shift = event.shiftKey && (letter || key.length > 1 || event.altKey);
  return `${event.metaKey || event.ctrlKey ? "Mod+" : ""}${event.altKey ? "Alt+" : ""}${shift ? "Shift+" : ""}${key}`;
}

const parts = (combo: string) => { const [, mod, alt, shift, key] = /^(Mod\+)?(Alt\+)?(Shift\+)?(.+)$/.exec(combo) ?? ["", "", "", "", combo]; return { mod: Boolean(mod), alt: Boolean(alt), shift: Boolean(shift), key }; };
const SIGNS: Record<string, string> = { ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", Escape: "Esc", Backspace: "⌫", "-": "−" };

/** A shortcut the way this computer writes it: ⇧⌘Z or Ctrl+Shift+Z. */
export function showCombo(combo: string): string {
  const { mod, alt, shift, key } = parts(combo);
  const sign = SIGNS[key] ?? key;
  return isMac ? `${alt ? "⌥" : ""}${shift ? "⇧" : ""}${mod ? "⌘" : ""}${sign}` : `${mod ? "Ctrl+" : ""}${alt ? "Alt+" : ""}${shift ? "Shift+" : ""}${sign}`;
}
/** The same, for `aria-keyshortcuts`. */
const ariaCombo = (combo: string) => { const { mod, alt, shift, key } = parts(combo); return `${mod ? (isMac ? "Meta+" : "Control+") : ""}${alt ? "Alt+" : ""}${shift ? "Shift+" : ""}${key === "+" ? "Plus" : key}`; };

/** A single character with nothing held down, which dictation can type by accident. */
export const isLoneCharacter = (combo: string) => { const { mod, alt, key } = parts(combo); return !mod && !alt && key.length === 1; };

type Choices = Pick<ReturnType<typeof useComfort.getState>, "keys" | "letters">;
export const keysOf = (id: ActionId, { keys, letters }: Choices = useComfort.getState()): string[] => (keys[id] ?? SHORTCUTS[id].keys).filter((combo) => letters || !isLoneCharacter(combo));

/** Which action each combination runs. A key somebody chose wins over one that came with the editor. */
export function bindings(choices: Choices = useComfort.getState()): Map<string, ActionId> {
  const map = new Map<string, ActionId>();
  for (const chosen of [false, true]) for (const id of ACTION_IDS) if (Boolean(choices.keys[id]) === chosen) for (const combo of keysOf(id, choices)) map.set(combo, id);
  return map;
}

/** The first key of an action, ready to show, and in the form assistive technology expects. */
export function useKeys(id: ActionId | undefined): { shown?: string; aria?: string } {
  const combo = useComfort((state) => (id ? keysOf(id, state)[0] : undefined));
  return combo ? { shown: showCombo(combo), aria: ariaCombo(combo) } : {};
}
