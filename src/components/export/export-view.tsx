"use client";

import { Thumbnail } from "@remotion/player";
import { Braces, Captions, Check, CircleAlert, Copy, Download, FileText, Image as ImageIcon, ListOrdered, Loader2 } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { Row, Segmented, SelectRow } from "@/components/bench/fields";
import { Panel, PanelTitle } from "@/components/bench/panel";
import { downloadBlob, exportStill, fileSlug } from "@/components/export/still";
import { useCheck } from "@/components/studio/check-dialog";
import { Button } from "@/components/ui/button";
import { useElementSize } from "@/hooks/use-element-size";
import { chapterList } from "@/lib/edl/chapters";
import { formatClock, formatTimecode } from "@/lib/edl/time";
import { toSrt, toTranscript, toVtt } from "@/lib/edl/srt";
import { shorten } from "@/lib/library/names";
import { MainComposition } from "@/remotion/MainComposition";
import { mapKeys } from "@/remotion/maps/keys";
import { getPreset } from "@/remotion/presets";
import { currentFrame, seekTo } from "@/store/playback-store";
import { markOf, setExport, useExport } from "@/store/export-store";
import { useProjectStore } from "@/store/project-store";
import { setUi } from "@/store/ui-store";
import type { RenderOptions } from "@/types/timeline";

const StatusSchema = z.object({
  status: z.enum(["preparing", "rendering", "done", "error", "cancelled"]),
  progress: z.number(),
  error: z.string().nullish(),
  note: z.string().nullish(),
});
const POLL_MS = 600;
const SIZES: { value: RenderOptions["shortSide"]; label: string }[] = [
  { value: 720, label: "720p" },
  { value: 1080, label: "1080p" },
  { value: 1440, label: "1440p" },
  { value: 2160, label: "4K" },
];
/** Rough bytes per pixel per frame for each quality, from renders of the sample clip. */
const DENSITY = { draft: 0.0028, standard: 0.0058, high: 0.0105 } as const;

export function ExportView() {
  const project = useProjectStore((state) => state.project)!;
  const made = useExport((state) => state.render);
  /** The one of this edit. Another one that is on its way only means waiting. */
  const render = made?.edit === project.id ? made : null;
  const other = made && !render && (made.status === "preparing" || made.status === "rendering") ? made : null;
  const [options, setOptions] = useState<RenderOptions>({ shortSide: 1080, quality: "standard" });
  const [error, setError] = useState<string | null>(null);
  const [frame, setFrame] = useState(currentFrame);
  const [stage, size] = useElementSize<HTMLDivElement>();
  const inputProps = useMemo(() => ({ project }), [project]);
  const { width, height, fps, durationInFrames } = project;
  const chapters = useMemo(() => chapterList(project), [project]);
  const active = render?.status === "preparing" || render?.status === "rendering";
  const watched = made?.status === "preparing" || made?.status === "rendering" ? made.id : undefined;
  const factor = options.shortSide / Math.min(width, height);
  const output = { width: Math.round(width * factor), height: Math.round(height * factor) };
  const megabytes = (output.width * output.height * durationInFrames * DENSITY[options.quality]) / 1e6;
  const fit = size ? Math.min(size.width / width, size.height / height) : 0;

  useEffect(() => {
    if (!watched) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let missed = 0;
    const over = (message: string | null) => { setExport((now) => (now?.id === watched ? null : now)); setError(message); };
    const poll = async () => {
      const response = await fetch(`/api/render/${watched}`).catch(() => null);
      if (stopped) return;
      // One that was started before this page was loaded may be long gone. Nobody has to hear about that.
      if (response?.status === 404) return over(useExport.getState().render?.found ? null : "The server lost track of this export. Start it again.");
      const status = response?.ok ? StatusSchema.safeParse(await response.json().catch(() => null)).data : undefined;
      if (stopped) return;
      if (!status) {
        // The export goes on without anyone asking, so a question that got lost is asked again.
        missed += 1;
        timer = setTimeout(poll, Math.min(8000, POLL_MS * 2 ** missed));
        return;
      }
      missed = 0;
      if (status.status === "error") return over(status.error ?? "The render failed.");
      setExport((now) => (now?.id === watched ? { ...now, found: false, status: status.status, progress: status.progress, note: status.note, left: status.progress > 0.08 ? ((Date.now() - now.startedAt) / 1000 / status.progress) * (1 - status.progress) : null } : now));
      timer = setTimeout(poll, POLL_MS);
    };
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [watched]);

  const start = async () => {
    setError(null);
    const begun = { edit: project.id, title: project.title, mark: markOf(project), options, startedAt: Date.now(), status: "preparing" as const, progress: 0, left: null };
    setExport({ id: "", ...begun });
    try {
      const response = await fetch("/api/render", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project, options, maps: mapKeys() }) });
      const body = await response.json();
      if (!response.ok) throw new Error(typeof body?.error === "string" ? body.error : "The export could not start.");
      setExport({ id: z.string().parse(body.id), ...begun });
    } catch (cause) {
      setExport(null);
      setError(cause instanceof Error ? cause.message : "The export could not start.");
    }
  };
  const cancel = () => {
    if (made?.id) void fetch(`/api/render/${made.id}`, { method: "DELETE" });
    setExport(null);
  };

  const done = render?.status === "done";
  const mark = useMemo(() => (done ? markOf(project) : ""), [done, project]);
  const stale = done && (render.mark !== mark || render.options.shortSide !== options.shortSide || render.options.quality !== options.quality);
  const percent = Math.round((render?.progress ?? 0) * 100);
  const left = render?.left;
  const href = render ? `/api/render/${render.id}/file?name=${encodeURIComponent(project.title)}` : "";

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[320px_minmax(0,1fr)] gap-1 px-1 pb-1 max-md:grid-cols-1 max-md:grid-rows-[minmax(220px,40vh)_auto] max-md:overflow-y-auto">
      <Panel label="Export settings" className="max-md:order-2">
        <PanelTitle>Export settings</PanelTitle>
        <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
          <div className="space-y-3.5 border-b p-4">
            <h3 className="font-semibold">Video</h3>
            <Row label="Resolution">
              <Segmented label="Resolution" className="flex-1" value={String(options.shortSide)} onChange={(value) => setOptions({ ...options, shortSide: Number(value) as RenderOptions["shortSide"] })} options={SIZES.map((s) => ({ value: String(s.value), label: s.label }))} />
            </Row>
            <SelectRow label="Quality" value={options.quality} options={[{ value: "draft", label: "Draft, small file" }, { value: "standard", label: "Standard" }, { value: "high", label: "High, large file" }]} onChange={(quality) => setOptions({ ...options, quality })} />
            <dl className="grid grid-cols-[6rem_1fr] gap-y-1.5">
              <dt className="text-muted-foreground">Format</dt><dd>MP4, H.264 with AAC sound</dd>
              <dt className="text-muted-foreground">Frame</dt><dd className="tabular">{output.width} × {output.height}, {fps} fps</dd>
              <dt className="text-muted-foreground">Length</dt><dd className="tabular">{formatClock(durationInFrames / fps)}</dd>
              <dt className="text-muted-foreground">Size</dt><dd className="tabular">About {megabytes < 10 ? megabytes.toFixed(1) : Math.round(megabytes)} MB</dd>
            </dl>

            {other ? (
              <div className="rounded-lg bg-white/5 p-3" role="status">
                <p className="text-pretty">“{shorten(other.title, 40)}” is being exported, {Math.round(other.progress * 100)}% done. There is one at a time.</p>
                <Button variant="outline" size="sm" className="mt-2.5" onClick={cancel}>Stop that one</Button>
              </div>
            ) : active ? (
              <div aria-live="polite">
                <div role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Render progress" className="h-1.5 overflow-hidden rounded-full bg-black">
                  <div className="h-full rounded-full bg-value transition-[width] duration-500" style={{ width: `${percent}%` }} />
                </div>
                <div className="mt-2 flex items-center justify-between gap-3">
                  <p className="text-xs text-muted-foreground tabular">{render?.status === "preparing" ? "Preparing the renderer" : `${percent}%${left ? `, about ${left > 90 ? `${Math.round(left / 60)} min` : `${Math.max(1, Math.round(left))} s`} left` : ""}`}</p>
                  <Button variant="outline" size="sm" onClick={cancel}>Cancel</Button>
                </div>
              </div>
            ) : done && !stale ? (
              <div className="flex gap-2">
                <Button asChild className="flex-1"><a href={href} download><Download aria-hidden="true" />Download MP4</a></Button>
                <Button variant="outline" onClick={() => void start()}>Again</Button>
              </div>
            ) : (
              <>
                <Button className="w-full" onClick={() => void start()}>Export</Button>
                {stale ? <p className="text-xs text-pretty text-muted-foreground">Something changed since your last export. <a href={href} download className="text-value hover:underline">Download that version</a></p> : null}
              </>
            )}
            {render?.note && !stale ? <p role="status" className="rounded-md bg-raised p-2.5 text-xs text-pretty">{render.note}</p> : null}
            <CheckLine />
            {error ? <p role="alert" className="rounded-md bg-destructive/12 p-2.5 text-pretty text-destructive">{error}</p> : null}
          </div>

          <div className="space-y-1 p-4">
            <h3 className="mb-2 font-semibold">Other files</h3>
            <Other icon={<ImageIcon />} title="This frame" detail="PNG picture" onClick={() => { seekTo(frame); void exportStill(); }} />
            <Other icon={<Captions />} title="Subtitles" detail="SRT, for YouTube and players" disabled={project.captions.length === 0} onClick={() => downloadBlob(new Blob([toSrt(project)], { type: "application/x-subrip" }), `${fileSlug(project.title)}.srt`)} />
            <Other icon={<Captions />} title="Subtitles for the web" detail="VTT, with the speakers’ names" disabled={project.captions.length === 0} onClick={() => downloadBlob(new Blob([toVtt(project)], { type: "text/vtt" }), `${fileSlug(project.title)}.vtt`)} />
            <Other icon={<ListOrdered />} title="Chapters" detail={chapters ? "Times and titles, for the description" : "Start one on the timeline first"} disabled={!chapters} copy onClick={() => void navigator.clipboard.writeText(chapters).then(() => toast.success("Copied. Paste it into the description of the video."), () => downloadBlob(new Blob([chapters], { type: "text/plain" }), `${fileSlug(project.title)}-chapters.txt`))} />
            <Other icon={<FileText />} title="Transcript" detail="Text, to read instead of watch" disabled={project.captions.length === 0} onClick={() => downloadBlob(new Blob([toTranscript(project)], { type: "text/plain" }), `${fileSlug(project.title)}.txt`)} />
            <Other icon={<Braces />} title="Edit list" detail="JSON, everything on the timeline" onClick={() => downloadBlob(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }), `${fileSlug(project.title)}.edl.json`)} />
          </div>
        </div>
      </Panel>

      <Panel label="Preview">
        <PanelTitle>{getPreset(project.activePresetId).name}</PanelTitle>
        <div className="flex min-h-0 flex-1 bg-[#0a0a0a] p-4">
          <div ref={stage} className="relative min-w-0 flex-1">
            {fit > 0 ? (
              <div className="absolute top-1/2 left-1/2 -translate-1/2 overflow-hidden bg-black" style={{ width: Math.floor(width * fit), height: Math.floor(height * fit) }}>
                <Thumbnail component={MainComposition} inputProps={inputProps} compositionWidth={width} compositionHeight={height} durationInFrames={durationInFrames} fps={fps} frameToDisplay={Math.min(frame, durationInFrames - 1)} style={{ width: "100%", height: "100%" }} />
                {active ? <div className="absolute inset-0 flex items-center justify-center bg-black/45"><Loader2 className="size-6 animate-spin" aria-label="Exporting" /></div> : null}
              </div>
            ) : null}
          </div>
        </div>
        <div className="flex h-11 shrink-0 items-center gap-3 border-t px-4">
          <span className="w-18 font-semibold text-value tabular">{formatTimecode(frame, fps)}</span>
          <input type="range" min={0} max={durationInFrames - 1} value={Math.min(frame, durationInFrames - 1)} onChange={(event) => setFrame(event.target.valueAsNumber)} aria-label="Frame to preview" className="edith-range min-w-0 flex-1" style={{ "--fill": `${(frame / Math.max(1, durationInFrames - 1)) * 100}%` } as React.CSSProperties} />
          <span className="text-muted-foreground tabular">{formatTimecode(durationInFrames, fps)}</span>
        </div>
      </Panel>
    </div>
  );
}

/** Says before the export, not after, when people would be shut out. */
function CheckLine() {
  const { findings } = useCheck();
  const problems = findings.filter((f) => f.level === "problem").length;
  const [Icon, tone, text] = problems > 0 ? ([CircleAlert, "text-destructive", problems === 1 ? "One thing shuts people out" : `${problems} things shut people out`] as const) : findings.length > 0 ? ([CircleAlert, "text-[#ffc56b]", findings.length === 1 ? "One thing could be easier to follow" : `${findings.length} things could be easier to follow`] as const) : ([Check, "text-[#5fd38d]", "Everyone can follow it, as far as Edith can see"] as const);
  return (
    <button type="button" onClick={() => setUi({ dialog: "check" })} className="flex w-full items-center gap-2 rounded-md bg-white/4 px-2.5 py-2 text-left text-xs outline-none hover:bg-white/9 focus-visible:ring-2 focus-visible:ring-ring">
      <Icon className={`size-3.5 shrink-0 ${tone}`} aria-hidden="true" /><span className="min-w-0 flex-1 text-pretty">{text}</span><span className="shrink-0 text-value">{findings.length > 0 ? "See" : "Details"}</span>
    </button>
  );
}

function Other({ icon, title, detail, onClick, disabled, copy }: { icon: ReactNode; title: string; detail: string; onClick: () => void; disabled?: boolean; copy?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-2.5 rounded-md p-2 text-left outline-none enabled:hover:bg-white/7 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 [&_svg]:size-4 [&_svg]:text-muted-foreground">
      {icon}
      <span className="min-w-0 flex-1"><span className="block">{title}</span><span className="block text-xs text-muted-foreground">{detail}</span></span>
      {copy ? <Copy aria-hidden="true" /> : <Download aria-hidden="true" />}
    </button>
  );
}
