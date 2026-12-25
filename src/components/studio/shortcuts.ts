/** One list for the help screen. The handler lives in use-shortcuts.ts. */
export const SHORTCUTS: { title: string; keys: [keys: string, what: string][] }[] = [
  { title: "Playback", keys: [["Space or K", "Play or pause"], ["L, J", "Play, or jump back a second"], ["← →", "Step one frame"], ["Shift ← →", "Step ten frames"], ["↑ ↓", "Previous or next edit"], ["Home, End", "Go to the start or end"]] },
  { title: "Tools", keys: [["V", "Selection"], ["C", "Razor"], ["H", "Hand"], ["T", "Add text"], ["S", "Snapping on or off"], ["M", "Add or remove a marker"]] },
  { title: "Editing", keys: [["⌘K", "Split at playhead"], ["Q", "Trim start to playhead"], ["W", "Trim end to playhead"], ["Delete", "Delete the selection"], ["⌘C, ⌘V", "Copy and paste"], ["⌘D", "Duplicate"], ["Alt ← →", "Nudge the selection"], ["⌘Z, ⇧⌘Z", "Undo and redo"]] },
  { title: "Timeline", keys: [["+ −", "Zoom in or out"], ["\\", "Fit the whole video"], ["⌘ scroll", "Zoom at the pointer"], ["Alt while dragging", "Ignore snapping"]] },
  { title: "Numbers", keys: [["Drag", "Change a blue value"], ["Shift, Alt", "Faster, finer"], ["Click", "Type a value"]] },
];
