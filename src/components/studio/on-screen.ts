import { toast } from "sonner";
import { isLayerOn, layerById, videoLayer } from "@/lib/edl/layers";
import { segmentAt } from "@/lib/edl/segments";
import { visibilityOf } from "@/lib/edl/visibility";
import { blockLabel, overlayKindName, overlayLabel, shorten } from "@/lib/library/names";
import { TRANSITION_NAMES } from "@/lib/library/transitions";
import { resolveTransitions } from "@/lib/edl/transitions";
import { getPreset } from "@/remotion/presets";
import { say } from "@/store/announcer";
import { currentFrame } from "@/store/playback-store";
import { useProjectStore } from "@/store/project-store";
import type { TimelineProject } from "@/types/timeline";

const holds = (frame: number) => (block: { startFrame: number; durationInFrames: number }) => frame >= block.startFrame && frame < block.startFrame + block.durationInFrames;

/** "1 minute 4 seconds": times as they are said, not as they are shown. */
export function spokenTime(frame: number, fps: number): string {
  const seconds = frame / fps;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round((seconds - minutes * 60) * 10) / 10;
  const part = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  return minutes === 0 ? part(rest, "second") : `${part(minutes, "minute")}${rest > 0 ? ` ${part(rest, "second")}` : ""}`;
}

/** Puts one moment of the video into words: the clip, what is on the picture, and what is heard. */
export function screenInWords(project: TimelineProject, frame: number): string {
  const { fps } = project;
  const now = holds(frame);
  const parts = [`At ${spokenTime(frame, fps)}`];
  const clip = segmentAt(project.aRollSegments, frame);
  if (clip) parts.push(isLayerOn(project, videoLayer(project)) ? blockLabel(project, { track: "aroll", id: clip.id }) : "The video is hidden");
  const crossing = resolveTransitions(project.aRollSegments, project.transitions, project.sourceDurationInFrames).find((t) => Math.abs(frame - t.cutFrame) <= t.effectiveFrames / 2);
  if (crossing) parts.push(`In the middle of a transition, ${TRANSITION_NAMES[crossing.kind === "preset" ? getPreset(project.activePresetId).defaultTransition : crossing.kind]}`);
  const seen = project.overlays.filter((o) => now(o) && visibilityOf(project, { track: "overlay", id: o.id }, frame).seen);
  if (seen.length > 0) parts.push(`On screen: ${seen.map((o) => `${overlayKindName(o)}, ${shorten(overlayLabel(o), 60)}`).join("; ")}`);
  const caption = project.captions.find(now);
  if (caption && visibilityOf(project, { track: "caption", id: caption.id }, frame).seen) parts.push(`Caption: ${caption.words.map((w) => w.text).join(" ")}`);
  const sounds = (project.audio ?? []).filter((a) => now(a) && isLayerOn(project, layerById(project, a.layer)!));
  if (sounds.length > 0) parts.push(`Playing: ${sounds.map((a) => a.name).join(", ")}`);
  if (seen.length + sounds.length === 0 && !caption) parts.push("Nothing on top of it");
  // Captions often bring a full stop of their own.
  return parts.map((part) => (/[.!?…]$/.test(part) ? part : `${part}.`)).join(" ");
}

/** Shows it and says it, for anyone who wants to check a moment without looking closely. */
export function describeScreen(): void {
  const { project } = useProjectStore.getState();
  if (!project) return;
  const words = screenInWords(project, currentFrame());
  toast(words, { id: "on-screen", duration: 6000 });
  say(words);
}
