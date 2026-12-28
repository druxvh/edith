"use client";

import { toast } from "sonner";
import { SelectRow, SliderRow, Switch } from "@/components/bench/fields";
import { FilePicker } from "@/components/properties/content-form";
import { readAudioSeconds } from "@/lib/client/api";
import { MUSIC, type SoundTemplate } from "@/lib/library/animations";
import { MAX_TURNS, type AudioBlock, type Track } from "@/types/timeline";

const REMOVE = "remove";
const ADD = "add";
const OWN = "own";

/** What an uploaded track is called, from its file. */
export const trackName = (file: File) => file.name.replace(/\.[^.]+$/, "").slice(0, 60);

/** Reads the length of an uploaded track, and says so when it cannot be read. */
export function withLength(file: File, use: (frames: number) => void): void {
  const url = URL.createObjectURL(file);
  void readAudioSeconds(url)
    .then((seconds) => use(Math.max(30, Math.floor(seconds * 30))))
    .catch(() => toast.error("That track could not be read."))
    .finally(() => URL.revokeObjectURL(url));
}

/**
 * The tracks that take over from the first one, the next at every chapter. The list goes round, so
 * a video can have more chapters than there are tracks.
 */
export function MusicTurns({ block, onChange }: { block: Pick<AudioBlock, "src" | "volume" | "turns">; onChange: (turns: Track[] | undefined) => void }) {
  const turns = block.turns ?? [];
  const own = MUSIC.find((m) => m.src === block.src)?.volume ?? block.volume;
  const track = (sound: SoundTemplate): Track => ({ name: sound.name, src: sound.src, sourceDurationInFrames: sound.frames, level: Math.min(4, Math.round((sound.volume / (own || 1)) * 100) / 100) });
  const change = (next: Track[]) => onChange(next.length > 0 ? next : undefined);
  const tracks = MUSIC.map((m) => ({ value: m.id, label: m.name }));
  return (
    <>
      <Switch label="Changes with the chapters" hint="The next track takes over at every chapter, and after the last one the first again." checked={turns.length > 0} onChange={(on) => change(on ? MUSIC.filter((m) => m.src !== block.src).map(track) : [])} />
      {turns.map((turn, i) => {
        const known = MUSIC.find((m) => m.src === turn.src);
        const put = (next: Track) => change(turns.map((t, k) => (k === i ? next : t)));
        return (
          <div key={i} className="space-y-2">
            <SelectRow
              label={`Track ${i + 2}`}
              value={known?.id ?? OWN}
              options={[...tracks, ...(known ? [] : [{ value: OWN, label: turn.name }]), { value: REMOVE, label: "Leave it out" }]}
              onChange={(id) => { const next = MUSIC.find((m) => m.id === id); if (id === REMOVE) change(turns.filter((_, k) => k !== i)); else if (next) put(track(next)); }}
            />
            {known ? null : <SliderRow label={`Volume of track ${i + 2}`} value={turn.level ?? 1} min={0} max={4} neutral={1} suffix="%" onChange={(level) => put({ ...turn, level })} />}
          </div>
        );
      })}
      {turns.length > 0 && turns.length < MAX_TURNS ? (
        <>
          <SelectRow label="Add a track" value={ADD} options={[{ value: ADD, label: "Choose one" }, ...tracks]} onChange={(id) => { const next = MUSIC.find((m) => m.id === id); if (next) change([...turns, track(next)]); }} />
          <FilePicker accept="audio/*,.mp3,.wav,.m4a,.ogg" label="a file of your own" hasFile={false} onRemove={() => {}} onPicked={(src, file) => withLength(file, (frames) => change([...turns, { name: trackName(file), src, sourceDurationInFrames: frames }]))} />
        </>
      ) : null}
    </>
  );
}
