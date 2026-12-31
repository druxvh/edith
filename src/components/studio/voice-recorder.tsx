"use client";

import { Mic, Square, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { IconButton } from "@/components/bench/icon-button";
import { addRecording } from "@/components/studio/actions";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePlayhead } from "@/hooks/use-playhead";
import { recordingToWav } from "@/lib/client/wav";
import { formatTimecode } from "@/lib/edl/time";
import { cn } from "@/lib/utils";
import { currentFrame, hushPlayback, pausePlayback, seekTo, togglePlayback, usePlaybackStore } from "@/store/playback-store";
import { useProjectStore } from "@/store/project-store";
import { setUi, useUiStore } from "@/store/ui-store";

type Step = "ready" | "count" | "recording" | "saving";
const COUNT_FROM = 3;

/** What went wrong, and what to do about it. */
function reason(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") return "The browser did not allow the microphone. Allow it for this page, then try again.";
  if (name === "NotFoundError") return "No microphone was found. Connect one, then try again.";
  if (name === "NotReadableError") return "Another program is using the microphone. Close it there, then try again.";
  if (error instanceof DOMException) return "The microphone could not be opened. Check it in the browser’s settings for this page, then try again.";
  return error instanceof Error ? error.message : "The recording did not work. Try again.";
}

/** Records a voice while the video plays, and puts it where the playhead was. Opens over the editor and leaves the picture in view. */
export function VoiceRecorder() {
  const open = useUiStore((state) => state.recorder);
  return open ? <Recorder /> : null;
}

function Recorder() {
  const fps = useProjectStore((state) => state.project?.fps ?? 30);
  const [step, setStep] = useState<Step>("ready");
  const [count, setCount] = useState(COUNT_FROM);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [microphones, setMicrophones] = useState<{ id: string; name: string }[]>([]);
  const [microphone, setMicrophone] = useState<string>("");
  const meter = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  /** Undoes whatever is under way: timers, the microphone, the hushed preview. */
  const end = useRef<(() => void) | null>(null);
  const finish = useRef<(() => void) | null>(null);
  const taking = useRef(false);
  const close = useCallback(() => {
    // Nobody closes this to throw away what they are just saying. The first time ends the take and keeps it.
    if (taking.current) return finish.current?.();
    end.current?.();
    setUi({ recorder: false });
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      close();
    };
    // Before the editor's own Escape, which would let go of the selection.
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      end.current?.();
    };
  }, [close]);
  usePlayhead((frame) => {
    if (clock.current) clock.current.textContent = formatTimecode(frame, fps);
  }, [fps]);

  const record = async () => {
    setError(null);
    setSaid(null);
    pausePlayback();
    let stream: MediaStream;
    if (!navigator.mediaDevices) {
      setError("Browsers only offer the microphone on a secure address: https, or localhost.");
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { ...(microphone && { deviceId: { exact: microphone } }), echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (problem) {
      setError(reason(problem));
      return;
    }
    // Names of microphones are only told once one of them may be used.
    const found = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === "audioinput" && device.deviceId);
    setMicrophones(found.map((device, i) => ({ id: device.deviceId, name: device.label || `Microphone ${i + 1}` })));

    const context = new AudioContext();
    const listener = context.createAnalyser();
    listener.fftSize = 512;
    context.createMediaStreamSource(stream).connect(listener);
    const heard = new Float32Array(listener.fftSize);
    let live = true;
    const watch = () => {
      if (!live) return;
      listener.getFloatTimeDomainData(heard);
      const loud = Math.sqrt(heard.reduce((sum, s) => sum + s * s, 0) / heard.length);
      if (meter.current) meter.current.style.transform = `scaleX(${Math.min(1, Math.sqrt(loud) * 1.7).toFixed(3)})`;
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);

    const from = currentFrame();
    const recorder = new MediaRecorder(stream);
    const parts: Blob[] = [];
    recorder.ondataavailable = (event) => parts.push(event.data);
    let louder = () => {};
    let keep = false;
    let skip = 0;
    let unfollow = () => {};
    let timer = 0;
    const release = () => {
      taking.current = false;
      live = false;
      clearTimeout(timer);
      unfollow();
      louder();
      if (recorder.state !== "inactive") recorder.stop();
      stream.getTracks().forEach((track) => track.stop());
      void context.close();
      end.current = null;
      finish.current = null;
    };
    end.current = release;

    recorder.onstop = () => {
      if (!keep) return;
      setStep("saving");
      void (async () => {
        try {
          const { file, seconds } = await recordingToWav(new Blob(parts, { type: recorder.mimeType }), "Voice-over", skip);
          setSaid(await addRecording(file, seconds, from));
          seekTo(from);
        } catch (problem) {
          setError(reason(problem));
        }
        setStep("ready");
      })();
    };
    const begin = () => {
      taking.current = true;
      setStep("recording");
      // The speakers would be recorded along with the voice.
      louder = hushPlayback();
      const opened = performance.now();
      recorder.start();
      let moving = false;
      unfollow = usePlaybackStore.subscribe(({ playing }) => {
        if (playing && !moving) {
          moving = true;
          skip = (performance.now() - opened) / 1000;
        } else if (!playing && moving) {
          // Paused, or the video is over.
          finish.current?.();
        }
      });
      togglePlayback();
    };
    finish.current = () => {
      keep = true;
      release();
      pausePlayback();
    };
    const tick = (left: number) => {
      if (left === 0) return begin();
      setCount(left);
      timer = window.setTimeout(() => tick(left - 1), 800);
    };
    setStep("count");
    tick(COUNT_FROM);
  };

  const busy = step === "count" || step === "recording";
  return (
    <section role="dialog" aria-label="Record a voice-over" className="fixed inset-x-0 bottom-10 z-[85] mx-auto w-[min(25rem,calc(100vw-1.5rem))] animate-in rounded-xl bg-popover p-3 shadow-2xl ring-1 ring-white/14 duration-150 fade-in-0 slide-in-from-bottom-3">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-sm font-semibold text-white">Voice-over</h2>
        <span ref={clock} className="font-mono text-[0.8125rem] text-value tabular" />
        <IconButton label="Close" size="icon-xs" onClick={close}><X /></IconButton>
      </div>
      <div className="mt-2 flex items-center gap-3">
        {busy ? (
          <button type="button" aria-label={step === "count" ? "Cancel" : "Stop and keep it"} title={step === "count" ? "Cancel" : "Stop and keep it"} onClick={() => { if (step === "recording") finish.current?.(); else { end.current?.(); setStep("ready"); } }} className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-black outline-none hover:bg-[#dcdce2] focus-visible:ring-2 focus-visible:ring-ring">
            {step === "count" ? <span className="text-lg font-semibold tabular">{count}</span> : <Square className="size-3.5 fill-current" aria-hidden="true" />}
          </button>
        ) : (
          <button type="button" autoFocus disabled={step === "saving"} aria-label="Record from the playhead" title="Record from the playhead" onClick={() => void record()} className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#e5484d] text-white outline-none hover:bg-[#f2555a] focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"><Mic className="size-4.5" aria-hidden="true" /></button>
        )}
        <div className="min-w-0 flex-1">
          <p role="status" className={cn("text-[0.8125rem] text-pretty", error ? "text-[#ffb4b0]" : "text-foreground")}>
            {error ?? (step === "count" ? `Starts in ${count}` : step === "recording" ? "Recording. The video plays without sound." : step === "saving" ? "Adding it to the timeline" : (said ?? "Speak while the video plays, starting at the playhead."))}
          </p>
          <span aria-hidden="true" className="mt-1.5 block h-1 overflow-hidden rounded-full bg-white/10"><span ref={meter} className={cn("block h-full origin-left scale-x-0 rounded-full", busy ? "bg-[#3ccf7e]" : "bg-transparent")} /></span>
        </div>
      </div>
      {microphones.length > 1 && !busy ? (
        <Select value={microphone || microphones[0].id} onValueChange={setMicrophone}>
          <SelectTrigger aria-label="Microphone" className="mt-3 w-full"><SelectValue /></SelectTrigger>
          <SelectContent>{microphones.map(({ id, name }) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent>
        </Select>
      ) : null}
      {said && step === "ready" ? <Button variant="ghost" size="xs" className="mt-2 -ml-1" onClick={close}>Done</Button> : null}
    </section>
  );
}
