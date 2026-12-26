"use client";

import { Keyboard, RotateCcw, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Field, Segmented, Switch } from "@/components/bench/fields";
import { useKeys } from "@/components/studio/shortcuts";
import { Button } from "@/components/ui/button";
import { isComfortDefault, resetComfort, setComfort, useComfort, type MotionChoice, type TextSize } from "@/store/comfort-store";
import { setUi } from "@/store/ui-store";

const SIZES: { value: TextSize; label: ReactNode; name: string }[] = [
  { value: "small", label: <span className="text-[0.6875rem]">Small</span>, name: "Small" },
  { value: "normal", label: <span className="text-xs">Normal</span>, name: "Normal" },
  { value: "large", label: <span className="text-sm">Large</span>, name: "Large" },
  { value: "largest", label: <span className="text-[0.9375rem]">Largest</span>, name: "Largest" },
];
const MOVEMENT: { value: MotionChoice; label: string }[] = [
  { value: "system", label: "As my computer" },
  { value: "less", label: "Less" },
  { value: "full", label: "All" },
];

/** Everything about using the editor with other eyes, hands or ears. The video has its own check. */
export function ComfortPage() {
  const comfort = useComfort();
  const [panels, items] = [useKeys("nextPanel").shown, useKeys("toTimeline").shown];
  const { text, contrast, motion, targets, focus, spoken, letters } = comfort;
  return (
    <>
      <header className="mb-4">
        <h2 className="text-base font-semibold text-white">Make the editor suit you</h2>
        <p className="mt-1 max-w-prose text-pretty text-muted-foreground">These change the editor in this browser, never the video. You see each one as you set it.</p>
      </header>
      <div className="max-w-lg space-y-4">
        <Field label="Text size">
          <Segmented label="Text size" className="h-8" value={text} options={SIZES} onChange={(next) => setComfort({ text: next })} />
        </Field>
        <Field label="Movement in the editor" hint="Less stops panels from sliding and things from glowing. Your video plays as it is.">
          <Segmented label="Movement in the editor" value={motion} options={MOVEMENT} onChange={(next) => setComfort({ motion: next })} />
        </Field>
        <Switch label="Higher contrast" hint="White on black, with an edge around everything you can press. Your computer’s own contrast setting counts as well." checked={contrast} onChange={(on) => setComfort({ contrast: on })} />
        <Switch label="Larger buttons and handles" hint="Also makes the rows of the timeline a little taller." checked={targets} onChange={(on) => setComfort({ targets: on })} />
        <Switch label="Thick ring around what the keyboard is on" checked={focus} onChange={(on) => setComfort({ focus: on })} />
        <Switch label="Spoken updates" hint="Tells a screen reader what changed, what is selected and where the playhead is." checked={spoken} onChange={(on) => setComfort({ spoken: on })} />
        <Switch label="Shortcuts of a single letter" hint="Turn this off if dictation or a resting hand sets them off. The ones with ⌘ or Alt stay." checked={letters} onChange={(on) => setComfort({ letters: on })} />

        <div className="space-y-2 rounded-md bg-white/4 p-3.5">
          <h3 className="font-semibold">Without a mouse</h3>
          <p className="text-pretty text-muted-foreground">{panels ? `${panels} goes from panel to panel. ` : ""}{items ? `${items} goes to the timeline, where the arrow keys walk from item to item, Enter selects and Shift F10 opens the menu.` : "In the timeline the arrow keys walk from item to item, Enter selects and Shift F10 opens the menu."} You can give any shortcut other keys.</p>
          <Button variant="secondary" size="sm" onClick={() => setUi({ settingsPage: "Shortcuts" })}><Keyboard aria-hidden="true" />See and change shortcuts</Button>
        </div>
        <div className="space-y-2 rounded-md bg-white/4 p-3.5">
          <h3 className="font-semibold">Can everyone follow the video?</h3>
          <p className="text-pretty text-muted-foreground">Edith can check your captions, colours, flashes and timing, and put most of what it finds right.</p>
          <Button variant="secondary" size="sm" onClick={() => setUi({ dialog: "check", settingsPage: null })}><ShieldCheck aria-hidden="true" />Check the video</Button>
        </div>
        <Button variant="ghost" size="sm" className="-ml-2" disabled={isComfortDefault(comfort)} onClick={resetComfort}><RotateCcw aria-hidden="true" />Put these back as they were</Button>
      </div>
    </>
  );
}
