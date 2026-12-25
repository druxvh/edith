"use client";

import dynamic from "next/dynamic";

/**
 * The studio reads localStorage and measures the window, so it only ever runs in the browser.
 * Skipping the server render means there is nothing to mismatch on hydration.
 */
export const StudioLoader = dynamic(
  () =>
    import("@/components/studio/studio").then(({ Studio, restoreSession }) => {
      restoreSession();
      return Studio;
    }),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-dvh flex-col gap-1 px-1 pb-1" role="status" aria-label="Opening the studio">
        <div className="h-10 shrink-0" />
        <div className="flex min-h-0 flex-1 gap-1">
          <div className="w-[350px] rounded-lg bg-panel max-lg:hidden" />
          <div className="flex-1 rounded-lg bg-panel" />
          <div className="w-[310px] rounded-lg bg-panel max-lg:hidden" />
        </div>
        <div className="h-[384px] shrink-0 rounded-lg bg-panel" />
      </div>
    ),
  },
);
