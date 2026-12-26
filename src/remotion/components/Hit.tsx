import type { CSSProperties, ReactNode } from "react";
import { useBlockMotion } from "../motion";

/**
 * The part of a graphic people grab. It carries the block's position, scale and rotation on
 * the outside, its entrance or exit inside that, and its loop inside that, so none of the
 * three can fight over one `transform`. The studio finds it by `data-hit`.
 */
export function Hit({ children, style, fill }: { children: ReactNode; style?: CSSProperties; fill?: boolean }) {
  const { transform, sheet, ...motion } = useBlockMotion();
  const { edge, loop } = sheet ? { edge: {}, loop: {} } : motion;
  // Inside a frame-sized block the wrappers must be frame-sized too, not as tall as their content.
  const size: CSSProperties = fill ? { width: "100%", height: "100%" } : {};
  return (
    <div data-hit style={{ maxWidth: "100%", ...style, ...transform }}>
      <div style={{ ...size, ...edge }}>
        <div style={{ ...size, ...loop }}>{children}</div>
      </div>
    </div>
  );
}
