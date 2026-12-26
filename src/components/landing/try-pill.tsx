"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * The way in, once the first screen and its own button have scrolled away. It steps aside
 * again while the closing button is on screen, so there is never the same button twice.
 */
export function TryPill({ after, until }: { after: string; until: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const [first, last] = [after, until].map((id) => document.getElementById(id));
    if (!first || !last) return;
    const seen = new Map<Element, boolean>([[first, true], [last, false]]);
    const note = (entries: IntersectionObserverEntry[]) => {
      for (const entry of entries) seen.set(entry.target, entry.isIntersecting);
      setShown(![...seen.values()].includes(true));
    };
    // The first screen counts as gone when only its last quarter is left at the top.
    const leaving = new IntersectionObserver(note, { rootMargin: "-25% 0px 0px 0px" });
    const arriving = new IntersectionObserver(note, { rootMargin: "0px 0px -20% 0px" });
    leaving.observe(first);
    arriving.observe(last);
    return () => {
      leaving.disconnect();
      arriving.disconnect();
    };
  }, [after, until]);
  return (
    <div
      inert={!shown}
      className={cn(
        "fixed inset-x-0 top-0 z-30 mx-auto flex max-w-[1320px] justify-end px-6 pt-5 transition-[opacity,translate,filter] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:translate-y-0 motion-reduce:blur-none",
        shown ? "pointer-events-none opacity-100" : "pointer-events-none -translate-y-4 opacity-0 blur-[6px]",
      )}
    >
      <Link
        href="/home"
        className={cn("group/pill flex h-10 items-center gap-1.5 rounded-full bg-white pr-4 pl-5 text-[15px] font-medium text-black shadow-[0_10px_40px_rgba(0,0,0,0.55)] transition-colors outline-none hover:bg-[#dfe2ea] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-black", shown && "pointer-events-auto")}
      >
        Try Edith
        <ArrowRight className="size-4 transition-transform duration-300 group-hover/pill:translate-x-0.5" aria-hidden="true" />
      </Link>
    </div>
  );
}
