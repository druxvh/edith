"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface Step {
  id: string;
  name: string;
  text: string;
  image: string;
  alt: string;
  width: number;
  height: number;
}

/** What happens to a clip, in order. The list stays put on wide screens while the pictures go by. */
export function Walk({ steps }: { steps: Step[] }) {
  const [active, setActive] = useState(0);
  const items = useRef<(HTMLElement | null)[]>([]);
  useEffect(() => {
    let raf = 0;
    // The step being read is the last one to have come past the middle of the screen.
    const look = () => {
      raf = 0;
      const line = window.innerHeight * 0.56;
      setActive(Math.max(0, items.current.findLastIndex((item) => item !== null && item.getBoundingClientRect().top < line)));
    };
    const onScroll = () => {
      raf ||= requestAnimationFrame(look);
    };
    look();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
  return (
    <div className="grid gap-x-14 md:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
      <nav aria-label="What Edith does" className="max-md:hidden">
        <ol className="sticky top-[34vh] space-y-1">
          {steps.map((step, i) => (
            <li key={step.id}>
              <a href={`#${step.id}`} aria-current={i === active ? "step" : undefined} className={cn("block rounded-md py-1 text-[clamp(1.35rem,2.5vw,2rem)] leading-tight font-semibold tracking-[-0.03em] transition-colors duration-300 outline-none focus-visible:ring-2 focus-visible:ring-ring", i === active ? "text-white" : "text-white/28 hover:text-white/60")}>{step.name}</a>
            </li>
          ))}
        </ol>
      </nav>
      <div className="space-y-20 md:space-y-32">
        {steps.map((step, i) => (
          <article key={step.id} id={step.id} ref={(element) => { items.current[i] = element; }} className="scroll-mt-[18vh]">
            <h3 className="mb-3 text-2xl font-semibold tracking-[-0.03em] text-white md:sr-only">{step.name}</h3>
            <Image src={step.image} alt={step.alt} width={step.width} height={step.height} sizes="(min-width: 768px) 60vw, 100vw" className="h-auto w-full rounded-2xl ring-1 ring-white/12" />
            <p className="mt-5 max-w-[36rem] text-[17px] leading-[1.5] text-pretty text-[#c4c8d4]">{step.text}</p>
          </article>
        ))}
      </div>
    </div>
  );
}
