"use client";

import { Waves } from "lucide-react";
import { useMemo } from "react";
import { SecondsRow, Section, SelectRow, SliderRow, Switch } from "@/components/bench/fields";
import { calmDown, CALM, setSmooth } from "@/components/studio/actions";
import { Button } from "@/components/ui/button";
import { needlessCuts } from "@/lib/edl/edit";
import { DEFAULT_FLOW, joinsOf, JOIN_NAMES } from "@/lib/edl/flow";
import { editProject, useProjectStore } from "@/store/project-store";
import { JOINS, type Flow } from "@/types/timeline";

const JOIN_OPTIONS = JOINS.map((value) => ({ value, label: JOIN_NAMES[value] }));
const many = (count: number, one: string, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;

/** How every shot of the video passes into the next. A transition on a cut, or a choice on a clip, comes before it. */
export function FlowSection() {
  const project = useProjectStore((state) => state.project)!;
  const { aRollSegments, transitions, sourceDurationInFrames, subject, flow, fps } = project;
  const { counts } = useMemo(() => joinsOf({ aRollSegments, transitions, sourceDurationInFrames, subject, flow: flow ?? { ...DEFAULT_FLOW, least: 0 } }, fps), [aRollSegments, transitions, sourceDurationInFrames, subject, flow, fps]);
  const needless = useMemo(() => needlessCuts(project, CALM), [project]);
  const seconds = needless.reduce((sum, { from, to }) => sum + to - from, 0) / fps;
  const set = (patch: Partial<Flow>, field: string) => editProject((p) => (p.flow ? { ...p, flow: { ...p.flow, ...patch } } : p), { mergeKey: `flow:${field}`, label: "Changed how shots join" });
  return (
    <Section title="Cuts and camera" onReset={flow && JSON.stringify(flow) !== JSON.stringify(DEFAULT_FLOW) ? () => editProject((p) => ({ ...p, flow: DEFAULT_FLOW }), { label: "Went back to the usual smooth cuts" }) : undefined}>
      <Switch label="Smooth cuts" hint="Shots pass softly into each other, also where the recording itself changes camera." checked={flow !== undefined} onChange={setSmooth} />
      {flow ? (
        <>
          <SelectRow label="In one shot" value={flow.jump} options={JOIN_OPTIONS} onChange={(jump) => set({ jump }, "jump")} />
          {flow.jump === "cut" ? null : <SecondsRow label="Takes" frames={flow.jumpFrames} fps={fps} min={2} onChange={(frames) => set({ jumpFrames: Math.min(30, Math.max(2, frames)) }, "jumpFrames")} />}
          <SelectRow label="To a new shot" value={flow.change} options={JOIN_OPTIONS} onChange={(change) => set({ change }, "change")} />
          {flow.change === "cut" ? null : <SecondsRow label="Takes" frames={flow.changeFrames} fps={fps} min={2} onChange={(frames) => set({ changeFrames: Math.min(45, Math.max(2, frames)) }, "changeFrames")} />}
          <SliderRow label="Slow push-in" value={flow.push} min={0} max={0.12} step={0.005} neutral={DEFAULT_FLOW.push} suffix="%" precision={1} onChange={(push) => set({ push }, "push")} />
          <SecondsRow label="Shortest shot" frames={flow.least} fps={fps} onChange={(frames) => set({ least: Math.min(60, Math.max(0, frames)) }, "least")} />
          <SecondsRow label="Hold a layout" frames={flow.settle} fps={fps} onChange={(frames) => set({ settle: Math.min(150, Math.max(0, frames)) }, "settle")} />
          <p className="text-xs text-pretty text-muted-foreground">Shots under the shortest are flashes, so the one beside them stays on. A layout is held when the next graphic with one comes this soon.</p>
        </>
      ) : null}
      <p className="flex items-start gap-2 text-xs text-pretty text-muted-foreground">
        <Waves className="mt-px size-3.5 shrink-0" aria-hidden="true" />
        {many(counts.jumps, "cut")} within a shot, {many(counts.changes, "change")} of shot{counts.hidden > 0 ? `, ${many(counts.hidden, "flash", "flashes")} left out` : ""}.
      </p>
      {needless.length > 0 ? (
        <Button variant="secondary" size="sm" onClick={calmDown} title="Puts back short pauses and lone filler words, so there are fewer cuts">
          Calm {many(needless.length, "small cut")}, {seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} s longer
        </Button>
      ) : null}
    </Section>
  );
}
