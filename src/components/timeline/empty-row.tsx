"use client";

import { Plus } from "lucide-react";
import { useRef } from "react";
import { addFile, addGraphic, openLibrary } from "@/components/studio/actions";
import { GRAPHICS } from "@/lib/library/graphics";
import { currentFrame } from "@/store/playback-store";
import { select, setUi, type LibrarySection } from "@/store/ui-store";
import type { Layer } from "@/types/timeline";

const PLAIN_TEXT = GRAPHICS.find((g) => g.name === "Plain text")!;
const PICTURES = "image/*,video/mp4,video/quicktime,video/webm,.mov";
const SOUNDS = "audio/mpeg,audio/wav,audio/mp4,audio/ogg,.mp3,.wav,.m4a,.ogg";

/** The first thing to put on a layer: words, a file, or something from a part of the library. */
function firstThing({ role, kind, id }: Layer): { label: string; files?: string; section?: LibrarySection; record?: boolean } {
  if (role === "text") return { label: "Add text" };
  if (role === "media") return { label: "Add a picture or video", files: PICTURES };
  if (role === "effects") return { label: "Add an effect", section: "effects" };
  if (role === "voice") return { label: "Record a voice-over", record: true };
  if (role === "music" || id === "music") return { label: "Add music", files: SOUNDS };
  return kind === "sound" ? { label: "Add a sound", section: "sounds" } : { label: "Add a graphic", section: "graphics" };
}

/** What to do with a row that has nothing on it yet, said on the row itself. */
export function EmptyRow({ layer, left }: { layer: Layer; left: number }) {
  const file = useRef<HTMLInputElement>(null);
  const { label, files, section, record } = firstThing(layer);
  const start = () => {
    if (files) return file.current?.click();
    if (record) {
      select({ track: "layer", id: layer.id });
      return setUi({ recorder: true });
    }
    if (!section) return addGraphic(PLAIN_TEXT, { layer: layer.id });
    // What is chosen next goes on this layer.
    select({ track: "layer", id: layer.id });
    openLibrary(section);
  };
  return (
    <span className="sticky z-[1] flex h-full w-max items-center pl-1" style={{ left }}>
      <button
        type="button"
        title={`${label} to ${layer.name}`}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={start}
        className="flex h-5 items-center gap-1 rounded-[5px] px-1.5 text-[0.6875rem] text-muted-foreground outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Plus className="size-3" aria-hidden="true" />{label}, or drop {record ? "a file" : "one"} here
      </button>
      {files ? (
        <input
          ref={file}
          type="file"
          accept={files}
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
          onChange={(event) => {
            const chosen = event.target.files?.[0];
            event.target.value = "";
            if (chosen) addFile(chosen, { layer: layer.id, atFrame: currentFrame() });
          }}
        />
      ) : null}
    </span>
  );
}
