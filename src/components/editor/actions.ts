import { toast } from "sonner";
import { addOverlay, addTransition, moveCaption, moveOverlay, removeBlock, splitAt } from "@/lib/edl/edit";
import { resolveTransitions } from "@/lib/edl/transitions";
import { currentFrame, seekTo, usePlaybackStore } from "@/store/playback-store";
import { editProject, useProjectStore } from "@/store/project-store";
import { select, useUiStore, type Selection } from "@/store/ui-store";
import type { OverlayType } from "@/types/timeline";

/** Commands shared by the timeline, the inspector and the keyboard. */

const newId = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;

export function deleteSelection(): void {
  const { selection } = useUiStore.getState();
  const { project } = useProjectStore.getState();
  if (!selection || !project) return;
  if (selection.track === "aroll" && project.aRollSegments.length < 2) {
    toast("This is the only clip left, so it can’t be deleted.");
    return;
  }
  editProject((p) => removeBlock(p, selection.track, selection.id));
  select(null);
}

export function splitAtPlayhead(): void {
  const before = useProjectStore.getState().project;
  editProject((project) => splitAt(project, currentFrame()));
  if (useProjectStore.getState().project === before) toast("Too close to a cut. Move the playhead and try again.");
}

export function addGraphic(type: OverlayType): void {
  const { project } = useProjectStore.getState();
  if (!project) return;
  const id = newId("overlay");
  const next = addOverlay(project, type, currentFrame(), id);
  if (!next) {
    toast("The Charts & Motion track is full. Shorten or delete a graphic first.");
    return;
  }
  editProject(() => next);
  reveal({ track: "overlay", id });
}

export function addTransitionInto(segmentId: string): void {
  const id = newId("transition");
  editProject((project) => addTransition(project, segmentId, id));
  if (useProjectStore.getState().project?.transitions.some((t) => t.id === id)) reveal({ track: "transition", id });
}

export function nudgeSelection(frames: number): void {
  const { selection } = useUiStore.getState();
  if (selection?.track !== "overlay" && selection?.track !== "caption") return;
  const { id, track } = selection;
  editProject(
    (project) => {
      const block = (track === "overlay" ? project.overlays : project.captions).find((b) => b.id === id);
      if (!block) return project;
      return (track === "overlay" ? moveOverlay : moveCaption)(project, id, Math.max(0, block.startFrame + frames));
    },
    { mergeKey: `nudge:${id}` },
  );
}

/** Frames an entrance needs to settle, so a freshly selected graphic is shown complete. */
const SETTLE_FRAMES = 45;

/** Selects a block and, when it is off screen, parks the playhead where its content is visible. */
export function reveal(selection: NonNullable<Selection>): void {
  select(selection);
  const { project } = useProjectStore.getState();
  if (!project || usePlaybackStore.getState().playing) return;
  const now = currentFrame();
  if (selection.track === "transition") {
    const transition = resolveTransitions(project.aRollSegments, project.transitions, project.sourceDurationInFrames).find((t) => t.id === selection.id);
    if (transition && Math.abs(now - transition.cutFrame) > transition.effectiveFrames / 2) seekTo(transition.cutFrame);
    return;
  }
  const blocks = { aroll: project.aRollSegments, overlay: project.overlays, caption: project.captions }[selection.track];
  const block = blocks.find((b) => b.id === selection.id);
  if (!block) return;
  const last = block.startFrame + block.durationInFrames - 1;
  const settle = selection.track === "overlay" ? Math.min(SETTLE_FRAMES, Math.floor(block.durationInFrames / 2)) : 0;
  // Half way through settling is far enough in for every part to be on screen.
  if (now >= block.startFrame + Math.floor(settle / 2) && now <= last) return;
  seekTo(block.startFrame + settle);
}
