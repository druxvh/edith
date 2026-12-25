"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

const Wall = dynamic(() => import("@/components/landing/wall").then((m) => m.Wall), { ssr: false });

/** The library is the whole motion engine, so it is only fetched when someone scrolls near it. */
export function WallLoader() {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const watching = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), { rootMargin: "700px" });
    watching.observe(ref.current!);
    return () => watching.disconnect();
  }, []);
  return <div ref={ref} className="min-h-[46rem]">{near ? <Wall /> : null}</div>;
}
