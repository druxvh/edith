"use client";

import dynamic from "next/dynamic";

/** Home lists projects from localStorage and measures its preview, so it only runs in the browser. */
export const HomeLoader = dynamic(() => import("@/components/home/home").then((m) => m.Home), {
  ssr: false,
  loading: () => (
    <div className="flex h-dvh flex-col" role="status" aria-label="Loading Edith">
      <div className="h-12 shrink-0" />
      <div className="mx-auto grid w-full max-w-[1180px] gap-4 px-5 pt-4 sm:px-8 sm:pt-7 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="min-h-72 rounded-2xl bg-panel" />
        <div className="aspect-video rounded-xl bg-panel" />
      </div>
    </div>
  ),
});
