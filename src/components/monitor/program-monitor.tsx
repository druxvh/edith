"use client";

import { Player, type PlayerRef } from "@remotion/player";
import { Camera, ChevronFirst, ChevronLast, Crop, EyeOff, Frame, Grid3x3, Loader2, Maximize, MoreHorizontal, Pause, Play, StepBack, StepForward, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent, type SyntheticEvent } from "react";
import { IconButton } from "@/components/bench/icon-button";
import { exportStill } from "@/components/export/still";
import { heldItem } from "@/components/library/drag";
import { dragCaptions, dragOnCanvas, NO_GUIDES, type Guides } from "@/components/monitor/canvas-drag";
import { Holding } from "@/components/monitor/holding";
import { HoverBox, TransformBox } from "@/components/monitor/transform-box";
import { addFile, addGraphic, applyFix, applyLook, applyMotion, applyMove, applyStage, applyTransition, jumpToEdit, nudgeOnCanvas, reveal } from "@/components/studio/actions";
import { addEffectBlock, applyEffect } from "@/components/studio/effect-actions";
import { useKeys } from "@/components/studio/shortcuts";
import { templateById } from "@/components/timeline/timeline";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useElementSize } from "@/hooks/use-element-size";
import { usePlayhead } from "@/hooks/use-playhead";
import { focusXAt } from "@/lib/edl/subject";
import { ASPECTS, aspectOf, framingAt, setAspect, setFraming, type AspectRatio, type BlockRef } from "@/lib/edl/edit";
import { isLocked, videoLayer } from "@/lib/edl/layers";
import { segmentAt } from "@/lib/edl/segments";
import { clamp, formatTimecode } from "@/lib/edl/time";
import { coversFrame, visibilityOf, type Visibility } from "@/lib/edl/visibility";
import { blockLabel, overlayLabel, shorten } from "@/lib/library/names";
import { effectTemplate } from "@/lib/library/effects";
import { TRANSITIONS } from "@/lib/library/transitions";
import { graphicDef } from "@/remotion/graphics";
import { MainComposition } from "@/remotion/MainComposition";
import { useCrowding } from "@/store/comfort-store";
import { attachPlayer, currentFrame, pausePlayback, seekTo, stepBy, togglePlayback, usePlaybackStore } from "@/store/playback-store";
import { editProject, useProjectStore } from "@/store/project-store";
import { select, setHover, setUi, useUiStore } from "@/store/ui-store";
import { MAX_ZOOM, type OverlayBlock } from "@/types/timeline";

const ZOOMS = ["fit", "0.25", "0.5", "0.75", "1", "1.5"] as const;

/** Dressing that fills the frame but lets the picture through is picked on the timeline, or it would swallow every click. */
const letsThrough = (overlay: OverlayBlock) => overlay.type === "adjustment" ? overlay.props.area === "frame" || overlay.props.inverted === true : overlay.type === "motion" && graphicDef(overlay.props.kind)?.layout === "fill" && !coversFrame(overlay);

export function ProgramMonitor() {
  const project = useProjectStore((state) => state.project)!;
  const selection = useUiStore((state) => state.selection);
  const hover = useUiStore((state) => state.hover);
  const zoom = useUiStore((state) => state.zoom);
  const safeMargins = useUiStore((state) => state.safeMargins);
  const reframing = useUiStore((state) => state.reframing);
  const player = useRef<PlayerRef>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [stage, stageSize] = useElementSize<HTMLDivElement>();
  const [footage, setFootage] = useState<"loading" | "ready" | "failed">(project.aRollSrc ? "loading" : "ready");
  const [guides, setGuides] = useState<Guides>(NO_GUIDES);
  const [editing, setEditing] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);
  const dragged = useRef(false);
  const inputProps = useMemo(() => ({ project }), [project]);
  const { width, height, durationInFrames, fps } = project;

  const fit = stageSize ? Math.min((stageSize.width - 12) / width, (stageSize.height - 12) / height) : 0;
  const scale = zoom ?? fit;
  const ready = fit > 0;
  const overlay = selection?.track === "overlay" ? project.overlays.find((o) => o.id === selection.id) : undefined;
  const hovered = hover?.track === "overlay" && hover.id !== overlay?.id ? project.overlays.find((o) => o.id === hover.id) : undefined;

  useEffect(() => {
    if (ready && player.current) return attachPlayer(player.current);
  }, [ready]);

  // Cutting footage can leave the playhead past the new end.
  useEffect(() => {
    if (usePlaybackStore.getState().currentFrame >= durationInFrames) seekTo(durationInFrames - 1);
  }, [durationInFrames]);

  /** The topmost graphic or caption under a point of the picture. */
  const at = (x: number, y: number): BlockRef | null => {
    const { overlays, captions } = useProjectStore.getState().project!;
    for (const hit of document.elementsFromPoint(x, y)) {
      const id = hit.closest("[data-hit]") ? hit.closest("[data-overlay-id]")?.getAttribute("data-overlay-id") : null;
      const found = id ? overlays.find((o) => o.id === id) : undefined;
      if (found && !letsThrough(found)) return { track: "overlay", id: found.id };
      if (hit.closest("[data-captions]")) {
        const now = currentFrame();
        const caption = captions.find((c) => now >= c.startFrame && now < c.startFrame + c.durationInFrames);
        if (caption) return { track: "caption", id: caption.id };
      }
    }
    return null;
  };

  const press = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    dragged.current = false;
    canvas.current?.focus({ preventScroll: true });
    if (reframing) return reframe(event);
    const hit = at(event.clientX, event.clientY);
    if (hit?.track === "caption" && canvas.current) return dragCaptions(event, { root: canvas.current, onGuides: setGuides, onMoved: () => (dragged.current = true) });
    if (hit?.track !== "overlay" || !canvas.current) return;
    // A press picks the graphic and a drag moves it straight away, without a click first.
    select(hit);
    dragOnCanvas(event, { id: hit.id, gesture: "move", root: canvas.current, scale, onGuides: setGuides, onMoved: () => (dragged.current = true) });
  };

  const click = (event: React.MouseEvent) => {
    if (dragged.current || reframing) return;
    const hit = at(event.clientX, event.clientY);
    if (hit) return hit.track === "overlay" ? select(hit) : reveal(hit);
    const under = segmentAt(project.aRollSegments, currentFrame());
    select(under && !(selection?.track === "aroll" && selection.id === under.id) ? { track: "aroll", id: under.id } : null);
  };

  /** Moves the clip inside its frame. Only while Reframe is on, so a stray drag never shifts the shot. */
  const reframe = (event: PointerEvent<HTMLDivElement>) => {
    const segment = segmentAt(project.aRollSegments, currentFrame());
    if (!segment || isLocked(project, videoLayer(project).id)) return;
    const element = event.currentTarget;
    const frame = clamp(currentFrame() - segment.startFrame, 0, segment.durationInFrames - 1);
    const chosen = framingAt(segment, frame);
    // Picks up where the picture is, also when it was following the speaker until now.
    const from = { ...chosen, focusX: focusXAt(project, segment, frame, chosen.focusX) };
    const start = { x: event.clientX, y: event.clientY };
    // How far the picture can travel at this zoom; at 1x only a cropped side has any slack.
    const slack = Math.max(0.35, from.zoom - 1 + (height > width ? 1 : 0));
    element.setPointerCapture(event.pointerId);
    const move = (e: globalThis.PointerEvent) => {
      dragged.current = true;
      editProject((p) => setFraming(p, segment.id, { focusX: clamp(from.focusX - (e.clientX - start.x) / (width * scale * slack), 0, 1), focusY: clamp(from.focusY - (e.clientY - start.y) / (height * scale * slack), 0, 1) }, frame), { mergeKey: `${segment.id}:reframe` });
    };
    const stop = () => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", stop);
      element.removeEventListener("pointercancel", stop);
    };
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", stop);
    element.addEventListener("pointercancel", stop);
  };

  // Attached by hand, because React's wheel listener cannot stop the page from scrolling.
  const wheel = useCallback((element: HTMLDivElement | null) => {
    canvas.current = element;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (!useUiStore.getState().reframing) return;
      event.preventDefault();
      const p = useProjectStore.getState().project!;
      const segment = segmentAt(p.aRollSegments, currentFrame());
      if (!segment) return;
      const frame = clamp(currentFrame() - segment.startFrame, 0, segment.durationInFrames - 1);
      editProject((q) => setFraming(q, segment.id, { zoom: clamp(framingAt(segment, frame).zoom * Math.exp(-event.deltaY * 0.0025), 1, MAX_ZOOM) }, frame), { mergeKey: `${segment.id}:reframe-zoom` });
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      element.removeEventListener("wheel", onWheel);
      canvas.current = null;
    };
  }, []);

  /* Things from the library can be dropped right where they should appear. */
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setDropping(false);
    const item = heldItem();
    const box = canvas.current!.getBoundingClientRect();
    const unit = (Math.min(width, height) / 1080) * scale;
    const position = { x: Math.round((event.clientX - box.left - box.width / 2) / unit), y: Math.round((event.clientY - box.top - box.height / 2) / unit) };
    if (!item) {
      for (const file of event.dataTransfer.files) addFile(file, { position });
      return;
    }
    const target = at(event.clientX, event.clientY);
    switch (item.kind) {
      case "graphic": {
        const template = templateById(item.id)!;
        const whole = (template.block.type === "motion" && graphicDef(template.block.props.kind)?.layout === "fill") || template.block.type === "title_card" || template.block.type === "kinetic_quote" || (template.block.type === "media" && template.block.props.fit === "full");
        return addGraphic(template, whole ? {} : { position });
      }
      case "effect": {
        const template = effectTemplate(item.id)!;
        if (template.area) return void addEffectBlock(template, { position });
        if (target?.track === "overlay" && template.on.includes("graphic")) return applyEffect(template, "selected", [{ on: "graphic", id: target.id }]);
        const clip = segmentAt(project.aRollSegments, currentFrame());
        return applyEffect(template, "block", clip && template.on.includes("picture") ? [{ on: "clip", id: clip.id }] : undefined);
      }
      case "transition":
        return applyTransition(TRANSITIONS.find((t) => t.id === item.id)!);
      case "look":
        return applyLook(item.look);
      case "move":
        return applyMove(item.move);
      case "stage":
        return applyStage(item.stage);
      case "motion":
        return applyMotion(item.edge, item.motion, target?.track === "overlay" ? target.id : undefined);
    }
  };

  const keys = (event: React.KeyboardEvent) => {
    const step = event.shiftKey ? 20 : 2;
    const move: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const by = move[event.key];
    if (by && !event.altKey && nudgeOnCanvas(...by)) {
      event.preventDefault();
      event.stopPropagation();
    } else if (event.key === "Enter" && overlay) setEditing(overlay.id);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={stage} className="thin-scroll relative min-h-0 flex-1 overflow-auto bg-black">
        {ready ? (
          <div className="grid min-h-full w-max min-w-full place-items-center p-1.5">
            <div className="relative" style={{ width: Math.floor(width * scale), height: Math.floor(height * scale) }}>
              <div
                ref={wheel}
                tabIndex={0}
                role="application"
                aria-label="Picture. Click a graphic to select it, drag to move it, arrow keys to nudge."
                data-testid="canvas"
                className={`edith-canvas absolute inset-0 overflow-hidden bg-black outline-none ${reframing ? "cursor-move" : hover ? "cursor-pointer" : ""}`}
                onPointerDown={press}
                onClick={click}
                onDoubleClick={(event) => {
                  const hit = at(event.clientX, event.clientY);
                  if (hit?.track === "overlay") setEditing(hit.id);
                }}
                onPointerMove={(event) => event.buttons === 0 && !reframing && setHover(at(event.clientX, event.clientY))}
                onPointerLeave={() => setHover(null)}
                onKeyDown={keys}
                onDragOver={(event) => {
                  if (!heldItem() && !event.dataTransfer.types.includes("Files")) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "copy";
                  setDropping(true);
                }}
                onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && setDropping(false)}
                onDrop={drop}
                // Media events do not bubble, but they can be caught on the way down. The player also
                // holds silent audio tags and card images, so only the video counts.
                onLoadedDataCapture={(event: SyntheticEvent) => event.target instanceof HTMLVideoElement && setFootage("ready")}
                onErrorCapture={(event: SyntheticEvent) => event.target instanceof HTMLVideoElement && !(event.target as HTMLElement).closest("[data-hit]") && setFootage("failed")}
              >
                <Player
                  ref={player}
                  component={MainComposition}
                  inputProps={inputProps}
                  durationInFrames={durationInFrames}
                  fps={fps}
                  compositionWidth={width}
                  compositionHeight={height}
                  controls={false}
                  clickToPlay={false}
                  spaceKeyToPlayOrPause={false}
                  doubleClickToFullscreen={false}
                  errorFallback={({ error }) => (
                    <div className="flex size-full items-center justify-center p-8 text-center text-muted-foreground">The preview stopped: {error.message}</div>
                  )}
                  style={{ width: "100%", height: "100%" }}
                />
                {footage === "loading" ? null : <Holding player={player} />}
                {safeMargins ? (
                  <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                    <span className="absolute inset-[5%] border border-white/45" />
                    <span className="absolute inset-[10%] border border-white/30" />
                    <span className="absolute top-1/2 left-1/2 h-3 w-px -translate-1/2 bg-white/60" />
                    <span className="absolute top-1/2 left-1/2 h-px w-3 -translate-1/2 bg-white/60" />
                  </div>
                ) : null}
                {footage === "loading" ? (
                  <div role="status" className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2.5 bg-black/80 text-white">
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Loading the clip
                  </div>
                ) : null}
                {footage === "failed" ? (
                  <p role="alert" className="pointer-events-none absolute inset-x-3 top-3 rounded-md bg-black/85 px-3 py-2 text-center text-xs text-pretty text-white ring-1 ring-white/20">
                    The original clip could not be loaded, so only the graphics will play. Add it again from Home to make a new edit.
                  </p>
                ) : null}
              </div>
              {hovered && !reframing ? <HoverBox key={hovered.id} id={hovered.id} name={shorten(overlayLabel(hovered))} canvas={canvas} scale={scale} /> : null}
              {overlay && !reframing ? <TransformBox key={overlay.id} overlay={overlay} canvas={canvas} scale={scale} onGuides={setGuides} editing={editing === overlay.id} onEditing={(on) => setEditing(on ? overlay.id : null)} /> : null}
              {guides.x.map((x) => <span key={`x${x}`} aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-[#ff5fd2]" style={{ left: x }} />)}
              {guides.y.map((y) => <span key={`y${y}`} aria-hidden="true" className="pointer-events-none absolute inset-x-0 h-px bg-[#ff5fd2]" style={{ top: y }} />)}
              {selection?.track === "aroll" && !reframing ? <span className="pointer-events-none absolute inset-0 ring-1 ring-white/50 ring-inset" /> : null}
              {dropping ? <span className="pointer-events-none absolute inset-0 ring-2 ring-value ring-inset" /> : null}
              {reframing ? <ReframeBar /> : <SeenNotice />}
            </div>
          </div>
        ) : null}
      </div>
      <Transport durationInFrames={durationInFrames} fps={fps} player={player} />
    </div>
  );
}

function ReframeBar() {
  return (
    <>
      <div className="pointer-events-none absolute inset-0 ring-2 ring-value ring-inset" aria-hidden="true">
        {[1, 2].map((i) => <span key={`v${i}`} className="absolute inset-y-0 w-px bg-white/35" style={{ left: `${(i * 100) / 3}%` }} />)}
        {[1, 2].map((i) => <span key={`h${i}`} className="absolute inset-x-0 h-px bg-white/35" style={{ top: `${(i * 100) / 3}%` }} />)}
      </div>
      <div className="absolute inset-x-0 top-2 z-10 flex justify-center px-2">
        <div className="flex items-center gap-3 rounded-full bg-black/85 py-1 pr-1 pl-3.5 text-xs text-white ring-1 ring-white/20">
          Drag to move the picture, scroll to zoom
          <Button size="xs" onClick={() => setUi({ reframing: false })}>Done</Button>
        </div>
      </div>
    </>
  );
}

/** Says why the selected thing is not in the picture right now, with a button that brings it back. */
function SeenNotice() {
  const selection = useUiStore((state) => state.selection);
  const project = useProjectStore((state) => state.project)!;
  const playing = usePlaybackStore((state) => state.playing);
  const [answer, setAnswer] = useState<Visibility>({ seen: true });
  const ref = selection && selection.track !== "layer" && selection.track !== "aroll" ? selection : null;
  usePlayhead((frame) => {
    const next: Visibility = ref ? visibilityOf(project, ref, frame) : { seen: true };
    setAnswer((old) => (old.seen === next.seen && (old.seen || (!next.seen && old.reason === next.reason)) ? old : next));
  }, [project, ref?.id, ref?.track]);
  if (!ref || playing || answer.seen) return null;
  const { fix } = answer;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-2 z-10 flex justify-center px-2">
      <div role="status" className="pointer-events-auto flex max-w-full items-center gap-2.5 rounded-full bg-black/88 py-1 pr-1 pl-3 text-xs text-white ring-1 ring-white/20">
        <EyeOff className="size-3.5 shrink-0 text-[#ffc56b]" aria-hidden="true" />
        <span className="min-w-0 truncate"><span className="font-medium">{shorten(blockLabel(project, ref), 22)}</span> <span className="text-white/75">{answer.reason}</span></span>
        {fix && answer.action ? <Button size="xs" className="shrink-0" onClick={() => applyFix(fix)}>{answer.action}</Button> : <span className="w-2" />}
      </div>
    </div>
  );
}

function Transport({ durationInFrames, fps, player }: { durationInFrames: number; fps: number; player: React.RefObject<PlayerRef | null> }) {
  const playing = usePlaybackStore((state) => state.playing);
  const zoom = useUiStore((state) => state.zoom);
  const safeMargins = useUiStore((state) => state.safeMargins);
  const reframing = useUiStore((state) => state.reframing);
  const markers = useProjectStore((state) => state.project!.markers);
  const aspect = useProjectStore((state) => aspectOf(state.project!));
  const [muted, setMuted] = useState(false);
  const [measure, size] = useElementSize<HTMLDivElement>();
  const crowding = useCrowding();
  const room = (size?.width ?? 0) / crowding;
  const keys = useKeys("play").shown;
  const timecode = useRef<HTMLSpanElement>(null);
  const head = useRef<HTMLSpanElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const last = Math.max(1, durationInFrames - 1);

  usePlayhead(
    (frame) => {
      if (timecode.current) timecode.current.textContent = formatTimecode(frame, fps);
      if (head.current) head.current.style.left = `${(frame / last) * 100}%`;
      if (fill.current) fill.current.style.width = `${(frame / last) * 100}%`;
      track.current?.setAttribute("aria-valuenow", String(frame));
      track.current?.setAttribute("aria-valuetext", formatTimecode(frame, fps));
    },
    [last, fps],
  );

  const scrub = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const element = event.currentTarget;
    const wasPlaying = usePlaybackStore.getState().playing;
    pausePlayback();
    element.setPointerCapture(event.pointerId);
    const seek = (x: number) => {
      const box = element.getBoundingClientRect();
      seekTo(clamp((x - box.left) / box.width, 0, 1) * last);
    };
    const move = (e: globalThis.PointerEvent) => seek(e.clientX);
    const stop = (e: globalThis.PointerEvent) => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", stop);
      element.removeEventListener("pointercancel", stop);
      if (wasPlaying) togglePlayback(e);
    };
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", stop);
    element.addEventListener("pointercancel", stop);
    seek(event.clientX);
  };

  const mute = () => {
    if (muted) player.current?.unmute();
    else player.current?.mute();
    setMuted(!muted);
  };

  return (
    <div ref={measure} className="shrink-0 border-t px-2.5 pt-1 pb-1">
      <div
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label="Position"
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={0}
        onPointerDown={scrub}
        className="group/scrub relative -my-1 flex h-6 cursor-pointer touch-none items-center outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span aria-hidden="true" className="absolute inset-x-0 h-1 rounded-full bg-[#2c2c31]" />
        <span ref={fill} aria-hidden="true" className="absolute left-0 h-1 rounded-full bg-value" />
        {markers?.map((marker) => <span key={marker.id} className="pointer-events-none absolute size-1.5 -translate-x-1/2 rotate-45 bg-[#5fd38d]" style={{ left: `${(marker.frame / last) * 100}%` }} />)}
        <span ref={head} aria-hidden="true" className="pointer-events-none absolute size-3 -translate-x-1/2 rounded-full bg-white shadow ring-2 ring-black/50 transition-transform group-hover/scrub:scale-120" />
      </div>
      <div className="grid h-8 grid-cols-[1fr_auto_1fr] items-center gap-1">
        <div className="flex min-w-0 items-center gap-1.5 font-mono text-[0.78125rem] whitespace-nowrap tabular">
          <span ref={timecode} data-testid="timecode" className="font-medium text-value">{formatTimecode(0, fps)}</span>
          {room > 480 ? <span className="text-muted-foreground">/ {formatTimecode(durationInFrames, fps)}</span> : null}
        </div>
        <div className="flex items-center">
          {room > 330 ? <IconButton label="Previous cut" shortcut="previousCut" onClick={() => jumpToEdit(-1)}><ChevronFirst /></IconButton> : null}
          <IconButton label="Back one frame" shortcut="frameBack" onClick={() => stepBy(-1)}><StepBack /></IconButton>
          <button type="button" aria-label={playing ? "Pause" : "Play"} title={`${playing ? "Pause" : "Play"}${keys ? ` (${keys})` : ""}`} onClick={togglePlayback} className="mx-1 flex size-8 items-center justify-center rounded-full bg-white text-black outline-none hover:bg-[#dcdce2] focus-visible:ring-2 focus-visible:ring-ring">
            {playing ? <Pause className="size-4 fill-current" /> : <Play className="size-4 translate-x-px fill-current" />}
          </button>
          <IconButton label="Forward one frame" shortcut="frameOn" onClick={() => stepBy(1)}><StepForward /></IconButton>
          {room > 330 ? <IconButton label="Next cut" shortcut="nextCut" onClick={() => jumpToEdit(1)}><ChevronLast /></IconButton> : null}
        </div>
        <div className="flex min-w-0 items-center justify-end gap-0.5">
          {room > 460 ? <IconButton label={muted ? "Turn sound on" : "Turn sound off"} onClick={mute}>{muted ? <VolumeX /> : <Volume2 />}</IconButton> : null}
          {room > 380 ? (
            <Select value={aspect} onValueChange={(value) => editProject((p) => setAspect(p, value as AspectRatio))}>
              <SelectTrigger size="sm" aria-label="Shape of the video" title="Shape of the video" className="w-[3.9rem] border-0 bg-transparent px-1.5 hover:bg-white/8"><SelectValue /></SelectTrigger>
              <SelectContent align="end">{(Object.keys(ASPECTS) as AspectRatio[]).map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent>
            </Select>
          ) : null}
          {room > 520 ? (
            <Select value={zoom === null ? "fit" : String(zoom)} onValueChange={(value) => setUi({ zoom: value === "fit" ? null : Number(value) })}>
              <SelectTrigger size="sm" aria-label="Preview size" title="Preview size" className="w-[3.65rem] border-0 bg-transparent px-1.5 hover:bg-white/8"><SelectValue /></SelectTrigger>
              <SelectContent align="end">{ZOOMS.map((z) => <SelectItem key={z} value={z}>{z === "fit" ? "Fit" : `${Number(z) * 100}%`}</SelectItem>)}</SelectContent>
            </Select>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label="More preview options" title="More"><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuCheckboxItem checked={reframing} onCheckedChange={(on) => { pausePlayback(); setUi({ reframing: on }); }}><Crop />Reframe the clip</DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem checked={safeMargins} onCheckedChange={(on) => setUi({ safeMargins: on })}><Grid3x3 />Safe margins</DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem checked={!muted} onCheckedChange={mute}><Volume2 />Sound</DropdownMenuCheckboxItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void exportStill()}><Camera />Save this frame as a picture</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => player.current?.requestFullscreen()}><Maximize />Full screen</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setUi({ zoom: null })}><Frame />Fit the preview</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
  );
}
