"use client";

import { ArrowRight, FolderOpen, Link2, Loader2, TriangleAlert, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { linkPicture } from "@/components/directions/direction-face";
import { Numbers, RhythmStrip } from "@/components/directions/rhythm-strip";
import { useJob } from "@/components/settings/model-status";
import { openJob } from "@/components/settings/models-page";
import { Button } from "@/components/ui/button";
import { studyReferences, uploadFile } from "@/lib/client/api";
import { factLines } from "@/lib/direction/words";
import { cn, newId } from "@/lib/utils";
import { hasKey, requestFor } from "@/store/settings-store";
import { linkId, linkOf, MAX_REFERENCES, type EditDirection, type Part, type Reference } from "@/types/direction";

interface Taken { id: string; kind: Reference["kind"]; name: string; file?: File; /** What to show of it here. */ preview: string }

const FILES = "video/mp4,video/quicktime,video/webm,.mov,image/png,image/jpeg,image/webp";
const kindOf = (file: File): "video" | "picture" | null => (/^video\//.test(file.type) || /\.(mov|mp4|webm)$/i.test(file.name) ? "video" : /^image\/(png|jpeg|webp)$/.test(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name) ? "picture" : null);
const WISHES: readonly [Part, string][] = [["rhythm", "Cuts and rhythm"], ["captions", "Captions"], ["feel", "Colours and type"], ["graphics", "Graphics"], ["sound", "Sound"]];

/** Bring what you like, have it studied, and watch it happen. */
export function StudyView({ files, onDone, onUnsaved }: { files: File[]; onDone: (direction: EditDirection, problem?: string) => void; /** Told whether something would be lost by closing. */ onUnsaved: (value: boolean) => void }) {
  const take = (list: File[]): Taken[] => list.flatMap((file) => { const kind = kindOf(file); return kind ? [{ id: newId("reference"), kind, name: file.name.replace(/\.\w+$/, ""), file, preview: URL.createObjectURL(file) }] : []; });
  const [taken, setTaken] = useState<Taken[]>(() => take(files).slice(0, MAX_REFERENCES));
  const [link, setLink] = useState("");
  /** Nothing chosen means all of it. */
  const [parts, setParts] = useState<Part[]>([]);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doing, setDoing] = useState<{ text: string; share: number | null } | null>(null);
  const [seen, setSeen] = useState<Reference[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const looker = useJob("look");
  const linkField = useId();
  const canWatch = hasKey("google") && (requestFor("look")?.provider ?? "google") === "google";

  useEffect(() => () => abort.current?.abort(), []);
  const some = taken.length > 0;
  useEffect(() => onUnsaved(some), [some, onUnsaved]);

  const add = (list: File[]) => {
    const next = take(list);
    if (next.length === 0 && list.length > 0) setError("Only videos (MP4, MOV, WebM) and pictures (JPG, PNG, WebP) can be studied.");
    else setError(null);
    setTaken((now) => [...now, ...next].slice(0, MAX_REFERENCES));
  };
  const addLink = () => {
    const id = linkId(link);
    if (!id) return setError("That is not the address of a YouTube video.");
    setError(null);
    setTaken((now) => [...now.filter((t) => t.kind !== "link"), { id: newId("reference"), kind: "link" as const, name: linkOf(id), preview: linkPicture(linkOf(id))! }].slice(0, MAX_REFERENCES));
    setLink("");
  };
  const drop = (reference: Taken) => { if (reference.file) URL.revokeObjectURL(reference.preview); setTaken((now) => now.filter((t) => t.id !== reference.id)); };

  const study = async () => {
    const controller = new AbortController();
    abort.current = controller;
    setError(null);
    setSeen([]);
    setDoing({ text: "Getting ready", share: 0 });
    try {
      const references = [];
      const own = taken.filter((t) => t.file);
      for (const reference of taken) {
        const { id, kind, name, file } = reference;
        const src = file ? await uploadFile(file, { signal: controller.signal, onProgress: (share) => setDoing({ text: `Adding “${name}”`, share: ((own.indexOf(reference) + share) / own.length) * 0.99 }) }) : name;
        references.push({ id, kind, name, src });
      }
      const { direction, problem } = await studyReferences({ references, look: requestFor("look"), ...(parts.length > 0 && { parts }) }, (line) => {
        if (line.type === "doing") setDoing({ text: line.text, share: line.share ?? null });
        else if (line.type === "reference") setSeen((now) => [...now, line.reference]);
      }, controller.signal);
      onDone({ ...direction, id: newId("direction"), updatedAt: Date.now() }, problem);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "The references could not be studied. Try again.");
    } finally {
      setDoing(null);
    }
  };

  if (doing) return <Studying taken={taken} seen={seen} doing={doing} onCancel={() => { abort.current?.abort(); setDoing(null); }} />;
  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); event.stopPropagation(); setOver(true); } }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); }}
      onDrop={(event) => { event.preventDefault(); event.stopPropagation(); setOver(false); add([...event.dataTransfer.files]); }}
    >
      <div className="thin-scroll flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-6 py-6 text-center">
        <div className="my-auto flex w-full max-w-xl flex-col items-center">
          <Frames taken={taken} spread={over} onDrop={drop} />
          <h2 className="mt-6 font-(family-name:--font-wordmark) text-[2rem] leading-[1.1] tracking-[-0.01em] text-white italic">What should it feel like?</h2>
          <p className="mt-2 max-w-md text-pretty text-muted-foreground">Bring videos or pictures you like. Edith works out how they are cut, coloured and written, and keeps it as a direction for your own edits.</p>
          <div className="mt-5 flex w-full flex-wrap items-center justify-center gap-2">
            <Button variant={taken.length > 0 ? "secondary" : "default"} size="lg" disabled={taken.length >= MAX_REFERENCES} onClick={() => input.current?.click()}><FolderOpen aria-hidden="true" />{taken.length > 0 ? "Add another" : "Choose files"}</Button>
            <form className="flex h-9 min-w-56 flex-1 items-center gap-2 rounded-lg bg-field pr-1 pl-3 ring-1 ring-line focus-within:ring-ring sm:max-w-72" onSubmit={(event) => { event.preventDefault(); addLink(); }}>
              <Link2 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <label htmlFor={linkField} className="sr-only">Address of a YouTube video</label>
              <input id={linkField} value={link} onChange={(event) => setLink(event.target.value)} placeholder="or a YouTube link" className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground" />
              <Button type="submit" variant="ghost" size="icon-sm" aria-label="Add the link" disabled={!link.trim()}><ArrowRight aria-hidden="true" /></Button>
            </form>
            <input ref={input} type="file" multiple accept={FILES} className="sr-only" tabIndex={-1} aria-label="Choose videos or pictures you like" onChange={(event) => { add([...(event.target.files ?? [])]); event.target.value = ""; }} />
          </div>
          {taken.some((t) => t.kind === "link") && !canWatch ? <p className="mt-3 max-w-md text-xs text-pretty text-[#ffb84d]">Only Google’s models can watch a link. <button type="button" onClick={() => openJob("look")} className="rounded-sm font-medium underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring">Add a Google key</button>, or drop the video itself in here.</p> : null}
          {taken.length > 0 ? (
            <fieldset className="mt-6">
              <legend className="mx-auto mb-2 text-muted-foreground">What are you after?</legend>
              <div className="flex flex-wrap justify-center gap-1">
                {[[null, "Everything"] as const, ...WISHES].map(([part, label]) => {
                  const on = part === null ? parts.length === 0 : parts.includes(part);
                  return <button key={label} type="button" aria-pressed={on} onClick={() => setParts((now) => (part === null ? [] : on ? now.filter((p) => p !== part) : now.length === WISHES.length - 1 ? [] : [...now, part]))} className={cn("h-7 rounded-full px-3 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "bg-white font-medium text-black" : "bg-white/8 text-foreground/80 hover:bg-white/14 hover:text-white")}>{label}</button>;
                })}
              </div>
            </fieldset>
          ) : null}
          {error ? <p role="alert" className="mt-5 flex max-w-md gap-2 rounded-lg bg-destructive/12 p-2.5 text-left text-pretty text-destructive"><TriangleAlert className="mt-px size-4 shrink-0" aria-hidden="true" />{error}</p> : null}
        </div>
      </div>
      <div className="flex min-h-13 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-t px-4 py-2.5">
        <p className="min-w-40 flex-1 text-xs text-pretty text-muted-foreground">
          {looker.connected ? <>{looker.name} looks at them, on top of what Edith measures itself.</> : <>Edith measures cuts, colours, captions and sound by itself. With a model it also understands type, graphics and structure.</>}{" "}
          <button type="button" onClick={() => openJob("look")} className="rounded-sm text-foreground underline underline-offset-2 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-ring">{looker.connected ? "Change" : "Connect one"}</button>
        </p>
        <Button disabled={taken.length === 0} onClick={() => void study()}>Study {taken.length > 1 ? `all ${taken.length}` : "it"}</Button>
      </div>
    </div>
  );
}

/** What was brought, fanned out like prints on a table. */
function Frames({ taken, spread, onDrop }: { taken: Taken[]; spread: boolean; onDrop: (reference: Taken) => void }) {
  const cards: (Taken | null)[] = taken.length > 0 ? taken : [null, null, null];
  const middle = (cards.length - 1) / 2;
  const step = (taken.length > 0 ? Math.min(148, 400 / Math.max(1, cards.length - 1)) : 92) * (spread ? 1.16 : 1);
  return (
    <ul className="relative h-32 w-full max-sm:scale-85" aria-label={taken.length > 0 ? "Your references" : undefined} aria-hidden={taken.length === 0}>
      {cards.map((card, i) => (
        <li key={card?.id ?? i} className="group/print absolute top-1 left-1/2 h-[104px] w-[164px] transition-transform duration-300 ease-out hover:z-10" style={{ transform: `translateX(calc(-50% + ${(i - middle) * step}px)) translateY(${Math.abs(i - middle) * (card ? 3 : 8)}px) rotate(${(i - middle) * (spread ? 5 : card ? 2.5 : 6)}deg)` }}>
          <span className={cn("absolute inset-0 overflow-hidden rounded-lg", card ? "bg-field shadow-[0_10px_30px_rgba(0,0,0,0.55)] ring-1 ring-white/25" : "border border-white/22 bg-panel transition-colors", spread && !card && "border-white/70")}>
            {card?.kind === "video" ? <video src={`${card.preview}#t=1`} muted playsInline preload="metadata" className="size-full object-cover" /> : null}
            {/* eslint-disable-next-line @next/next/no-img-element -- a file from this computer, or the picture of a link */}
            {card && card.kind !== "video" ? <img src={card.preview} alt="" className="size-full object-cover" /> : null}
            {card ? null : <span className="absolute inset-x-3 top-3 flex gap-1">{Array.from({ length: 7 }, (_, k) => <span key={k} className="h-1 flex-1 rounded-full bg-white/10" />)}</span>}
          </span>
          {card ? (
            <>
              <span className="absolute inset-x-1.5 bottom-1.5 truncate rounded-md bg-black/70 px-1.5 py-0.5 text-[0.6875rem] text-white opacity-0 transition-opacity group-focus-within/print:opacity-100 group-hover/print:opacity-100">{card.name}</span>
              <button type="button" aria-label={`Leave out “${card.name}”`} onClick={() => onDrop(card)} className="absolute -top-2 -left-2 flex size-6 items-center justify-center rounded-full bg-white text-black shadow outline-none hover:bg-[#dcdce2] focus-visible:ring-2 focus-visible:ring-ring"><X className="size-3.5" aria-hidden="true" /></button>
            </>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** While it is being studied: what is looked at, with what is found appearing one thing after the other. */
function Studying({ taken, seen, doing, onCancel }: { taken: Taken[]; seen: Reference[]; doing: { text: string; share: number | null }; onCancel: () => void }) {
  const waiting = taken[Math.min(seen.length, taken.length - 1)];
  const latest = seen.at(-1);
  const measured = latest?.measured;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="thin-scroll grid min-h-0 flex-1 gap-x-5 gap-y-4 overflow-y-auto p-4 max-md:content-start md:grid-cols-[minmax(0,1fr)_17rem] md:grid-rows-[minmax(0,1fr)]">
        <div className="relative flex min-w-0 flex-col justify-center overflow-hidden rounded-xl bg-field">
          {latest && latest.frames.length > 1 ? (
            <div className="grid grid-cols-4 gap-px">
              {latest.frames.slice(0, 12).map((frame, i) => (
                // eslint-disable-next-line @next/next/no-img-element -- stills the app has just stored
                <img key={frame.src} src={frame.src} alt="" className="aspect-video size-full animate-in object-cover fill-mode-backwards duration-500 fade-in-0 zoom-in-95" style={{ animationDelay: `${i * 60}ms` }} />
              ))}
            </div>
          ) : (
            <div className="aspect-video">
              {waiting.kind === "video" ? <video src={`${waiting.preview}#t=1`} muted playsInline preload="metadata" className="size-full object-contain opacity-70" /> : null}
              {/* eslint-disable-next-line @next/next/no-img-element -- a file from this computer, or the picture of a link */}
              {waiting.kind !== "video" ? <img src={waiting.preview} alt="" className="size-full object-contain opacity-70" /> : null}
            </div>
          )}
          <span className="edith-scan pointer-events-none absolute inset-y-0 w-1/3" aria-hidden="true" />
        </div>
        <div className="min-w-0 space-y-4 md:self-center">
          {measured ? (
            <>
              {measured.shots.length > 0 ? <Numbers measured={measured} /> : null}
              {measured.shots.length > 1 ? <RhythmStrip measured={measured} /> : null}
              <Swatches colours={measured.palette} />
              <ul className="space-y-1.5 text-pretty">
                {factLines(measured).map((line, i) => <li key={line} className="animate-in fill-mode-backwards duration-500 fade-in-0 slide-in-from-bottom-1" style={{ animationDelay: `${300 + i * 180}ms` }}>{line}</li>)}
              </ul>
            </>
          ) : <p className="text-pretty text-muted-foreground">{waiting.kind === "link" ? "The model watches it where it is. Nothing is downloaded." : "Edith finds every cut, counts the colours and listens to the sound, all by itself."}</p>}
        </div>
      </div>
      <div className="flex min-h-13 shrink-0 items-center gap-3 border-t px-4 py-2.5">
        <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
        <div className="min-w-0 flex-1" role="status">
          <p className="truncate">{doing.text}{doing.share !== null ? <span className="ml-2 font-mono text-xs text-muted-foreground tabular">{Math.round(doing.share * 100)}%</span> : null}</p>
          <span className="mt-1.5 block h-0.5 overflow-hidden rounded-full bg-white/12"><span className={cn("block h-full rounded-full bg-white transition-[width] duration-500", doing.share === null && "edith-waiting w-full bg-transparent")} style={doing.share === null ? undefined : { width: `${doing.share * 100}%` }} /></span>
        </div>
        <Button variant="outline" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

/** Colours in proportion to how much of them there is. A click copies one. */
export function Swatches({ colours, className }: { colours: { hex: string; share: number }[]; className?: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  if (colours.length === 0) return null;
  return (
    <ul className={cn("flex h-9 gap-px overflow-hidden rounded-md", className)} aria-label="Its colours">
      {colours.map(({ hex, share }, i) => (
        <li key={`${hex}-${i}`} className="group/swatch relative min-w-6" style={{ flexGrow: Math.max(0.07, share), background: hex }}>
          <button type="button" title={`${hex.toUpperCase()}. Click to copy`} aria-label={`Copy ${hex}`} onClick={() => { void navigator.clipboard?.writeText(hex.toUpperCase()).then(() => { setCopied(hex); setTimeout(() => setCopied(null), 1200); }).catch(() => undefined); }} className="absolute inset-0 flex items-end justify-start p-1 font-mono text-[0.625rem] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
            <span className="rounded-sm bg-black/70 px-1 text-white opacity-0 group-focus-within/swatch:opacity-100 group-hover/swatch:opacity-100">{copied === hex ? "Copied" : hex.toUpperCase()}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
