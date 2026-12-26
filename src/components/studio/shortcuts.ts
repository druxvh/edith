/** One list for the help screen. The handler lives in use-shortcuts.ts. */
export const SHORTCUTS: { title: string; keys: [keys: string, what: string][] }[] = [
  { title: "Find anything", keys: [["/", "Every command, graphic and transition by name"], ["?", "This list"]] },
  { title: "Playback", keys: [["Space or K", "Play or pause"], ["L, J", "Play, or jump back a second"], ["← →", "Step one frame"], ["Shift ← →", "Step ten frames"], ["↑ ↓", "Previous or next cut"], ["Home, End", "Go to the start or end"]] },
  { title: "Tools", keys: [["V", "Select and move"], ["C", "Razor"], ["T", "Add text"], ["S", "Snapping on or off"], ["M", "Add or remove a marker"], ["N", "Add a layer"], ["Esc", "Back to selecting, then select nothing"]] },
  { title: "Editing", keys: [["⌘K", "Split at the playhead"], ["Q", "Trim start to the playhead"], ["W", "Trim end to the playhead"], ["Delete", "Delete the selection"], ["⌘C, ⌘V", "Copy and paste"], ["⌘D", "Duplicate"], ["⌘A", "Select every graphic and sound"], ["Shift-click", "Add to the selection"], ["Alt ← →", "Nudge in time"], ["⌘Z, ⇧⌘Z", "Undo and redo"]] },
  { title: "On the picture", keys: [["Click", "Select a graphic"], ["Drag", "Move it straight away"], ["← ↑ → ↓", "Nudge it, after clicking the picture"], ["Shift", "Keep to one direction, or bigger nudges"], ["Alt", "Stop it lining up with things"], ["Double-click", "Change the words"]] },
  { title: "Timeline", keys: [["+ −", "Zoom in or out"], ["\\", "Show the whole video"], ["⌘ scroll", "Zoom at the pointer"], ["Middle-drag", "Pan"], ["Drag empty space", "Select with a box"], ["Alt-drag an item", "Drag a copy"]] },
  { title: "Numbers", keys: [["Drag", "Change a blue value"], ["Shift, Alt", "Faster, finer"], ["Click", "Type a value"]] },
];
