"use client";

import dynamic from "next/dynamic";

/** Home lists projects from localStorage and measures its monitor, so it only runs in the browser. */
export const HomeLoader = dynamic(() => import("@/components/home/home").then((m) => m.Home), {
  ssr: false,
  loading: () => (
    <div className="flex h-dvh flex-col px-1 pb-1" role="status" aria-label="Loading Edith">
      <div className="h-11 shrink-0" />
      <div className="grid min-h-0 flex-1 gap-1 lg:grid-cols-[minmax(0,1fr)_350px]">
        <div className="rounded-lg bg-panel" />
        <div className="rounded-lg bg-panel max-lg:hidden" />
      </div>
    </div>
  ),
});
