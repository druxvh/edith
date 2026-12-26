"use client";

import { useEffect } from "react";
import { spokenTime } from "@/components/studio/on-screen";
import { layerById, layerItems } from "@/lib/edl/layers";
import { spanOf } from "@/lib/edl/visibility";
import { blockLabel, overlayKindName, shorten } from "@/lib/library/names";
import { TRACK_NAMES } from "@/lib/library/describe";
import { say, useAnnouncer } from "@/store/announcer";
import { currentFrame, usePlaybackStore } from "@/store/playback-store";
import { useProjectStore, type Change } from "@/store/project-store";
import { sameRef, useUiStore, type Selection } from "@/store/ui-store";

function describeSelection(selection: Selection, count: number): string {
  const { project } = useProjectStore.getState();
  if (!project) return "";
  if (!selection) return "Nothing selected";
  if (count > 1) return `${count} items selected`;
  if (selection.track === "layer") {
    const layer = layerById(project, selection.id);
    if (!layer) return "";
    const items = layerItems(project, layer).length;
    return `Layer ${layer.name} selected, ${items === 1 ? "1 item" : `${items} items`}`;
  }
  const overlay = selection.track === "overlay" ? project.overlays.find((o) => o.id === selection.id) : undefined;
  const span = spanOf(project, selection);
  const time = span ? `, from ${spokenTime(span[0], project.fps)} to ${spokenTime(span[1], project.fps)}` : "";
  return `Selected ${overlay ? overlayKindName(overlay) : TRACK_NAMES[selection.track]}: ${shorten(blockLabel(project, selection), 60)}${time}`;
}

/** Tells screen readers what the rest of the editor shows: what changed, what is selected, where the playhead is. */
export function Announcer() {
  const { text, count } = useAnnouncer();
  useEffect(() => {
    let resting: ReturnType<typeof setTimeout>;
    /** When something was last selected or changed. The playhead often jumps along, which is not news of its own. */
    let busy = 0;
    let gathering: ReturnType<typeof setTimeout>;
    // A drag changes the video many times a second, and adding something also selects it. One sentence is enough for each.
    let news: { changed?: Change; selected?: boolean } = {};
    const gather = (more: typeof news) => {
      busy = Date.now();
      news = { ...news, ...more };
      clearTimeout(gathering);
      gathering = setTimeout(() => {
        const { changed, selected } = news;
        news = {};
        const { selection, extra } = useUiStore.getState();
        const known = selection && changed?.refs.some((ref) => sameRef(ref, selection));
        say([changed && `${changed.kind === "undo" ? "Undid: " : changed.kind === "redo" ? "Did again: " : ""}${changed.label}`, selected && !known && (selection || !changed) ? describeSelection(selection, extra.length + 1) : undefined].filter(Boolean).join(". "));
      }, 260);
    };
    const stops = [
      useProjectStore.subscribe((state, before) => {
        if (state.change && state.change.count !== before.change?.count) gather({ changed: state.change });
      }),
      useUiStore.subscribe((state, before) => {
        if (state.selection !== before.selection || state.extra !== before.extra) gather({ selected: true });
        if (state.tool !== before.tool) say(state.tool === "razor" ? "Razor. Click an item to cut it" : "Select and move");
        if (state.snapping !== before.snapping) say(state.snapping ? "Snapping is on" : "Snapping is off");
      }),
      usePlaybackStore.subscribe((state, before) => {
        const fps = useProjectStore.getState().project?.fps ?? 30;
        if (state.playing !== before.playing) say(state.playing ? "Playing" : `Paused at ${spokenTime(currentFrame(), fps)}`);
        if (state.playing || state.currentFrame === before.currentFrame) return;
        // Stepping through frames would talk without end, so it waits until the playhead rests.
        clearTimeout(resting);
        // Asked when the playhead moves, not when the timer runs out, which on a busy computer can be much later.
        const along = Date.now() - busy < 600;
        resting = setTimeout(() => !along && !usePlaybackStore.getState().playing && say(spokenTime(currentFrame(), fps)), 700);
      }),
    ];
    return () => {
      clearTimeout(resting);
      clearTimeout(gathering);
      for (const stop of stops) stop();
    };
  }, []);
  // Two regions take turns, because the same words written into one twice are only read once.
  return (
    <div className="sr-only">
      <div role="status" aria-live="polite">{count % 2 === 0 ? text : ""}</div>
      <div role="status" aria-live="polite">{count % 2 === 1 ? text : ""}</div>
    </div>
  );
}
