"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { DitherWord } from "@/components/landing/dithered";
import { PLAYHEAD_TOP, VoiceHills } from "@/components/landing/voice-hills";
import { Button } from "@/components/ui/button";

export type Line = [at: number, text: string];

export const TryIt = ({ size = "lg" }: { size?: "lg" | "sm" }) => (
  <Button asChild size={size} className={size === "lg" ? "h-11 rounded-full px-6 text-[15px]" : "rounded-full"}>
    <Link href="/home">Try it<ArrowRight aria-hidden="true" /></Link>
  </Button>
);

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/**
 * The first screen. The hills are the loudness of the podcast shown further down, and the
 * playhead moving over them says what is being said there.
 */
export function Hero({ levels, seconds, lines }: { levels: string; seconds: number; lines: Line[] }) {
  const label = useRef<HTMLParagraphElement>(null);
  const move = (now: number, x: number) => {
    const element = label.current;
    if (!element) return;
    const [time, words] = element.querySelectorAll("span");
    element.style.left = `${x * 100}%`;
    // Turns to the other side of the line before it can run off the page.
    element.dataset.side = x > 0.5 ? "left" : "right";
    if (time.textContent !== clock(now)) time.textContent = clock(now);
    const line = lines.findLast(([at]) => at <= now) ?? lines[0];
    if (words.textContent !== line[1]) words.textContent = line[1];
  };
  return (
    <section className="relative isolate h-[clamp(620px,100svh,980px)] overflow-hidden px-6 text-center">
      <VoiceHills levels={levels} seconds={seconds} onMove={move} className="absolute inset-0 -z-10 size-full" />
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 -z-10 h-[12%] bg-linear-to-b from-transparent to-app" />
      <div className="pt-[clamp(6.2rem,15.5svh,9.5rem)]">
        <h1 className="text-[clamp(3rem,min(10.5vw,13.4svh),7.2rem)] leading-[0.94] font-semibold tracking-[-0.055em] text-white">
          You talk.<br />Edith <DitherWord>cuts.</DitherWord>
        </h1>
        <p className="mx-auto mt-[clamp(1rem,2.6svh,1.7rem)] max-w-[34rem] text-[17px] leading-[1.5] text-pretty text-[#c4c8d4]">
          An editor for podcasts, interviews and lessons. It takes out the pauses, captions every word and puts graphics where the facts are. Then every piece is yours to move.
        </p>
        <div className="mt-[clamp(1.2rem,3.2svh,2rem)] flex flex-wrap items-center justify-center gap-2.5">
          <TryIt />
          <Button asChild size="lg" variant="outline" className="h-11 rounded-full border-white/20 bg-black/40 px-6 text-[15px] text-white"><a href="#before-and-after">See what it does</a></Button>
        </div>
      </div>
      {/* It repeats, slowly, what the podcast says, so it is kept from screen readers. */}
      <p ref={label} aria-hidden="true" data-side="left" className="group/head absolute left-1/2 h-0 text-[13px] whitespace-nowrap text-[#c4c8d4] max-sm:hidden" style={{ top: `${PLAYHEAD_TOP * 100}%` }}>
        <i className="absolute -top-1.5 -left-1.5 size-3 bg-white" />
        <span className="absolute -top-2.5 left-4 font-mono text-white tabular group-data-[side=left]/head:right-4 group-data-[side=left]/head:left-auto">0:04</span>
        <span className="absolute -top-2.5 left-14 max-w-[24rem] truncate group-data-[side=left]/head:right-14 group-data-[side=left]/head:left-auto">{lines[0][1]}</span>
      </p>
    </section>
  );
}
