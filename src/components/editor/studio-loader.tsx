"use client";

import dynamic from "next/dynamic";

/**
 * The studio reads localStorage and measures the window, so it only ever runs in the browser.
 * Skipping the server render means there is nothing to mismatch on hydration.
 */
export const StudioLoader = dynamic(
  () =>
    import("@/components/editor/studio").then(({ Studio, restoreSession }) => {
      restoreSession();
      return Studio;
    }),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-dvh flex-col" role="status" aria-label="Opening the studio">
        <div className="h-12 border-b bg-panel" />
        <div className="flex-1 bg-well" />
        <div className="h-60 border-t bg-panel" />
      </div>
    ),
  },
);
