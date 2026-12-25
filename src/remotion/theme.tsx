import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import { useVideoConfig } from "remotion";
import type { PresetTheme } from "../types/timeline";

const ThemeContext = createContext<PresetTheme | null>(null);

export function ThemeProvider({ theme, children }: { theme: PresetTheme; children: ReactNode }) {
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): PresetTheme {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error("Motion components must be rendered inside <ThemeProvider>.");
  return theme;
}

/** Lets the layout enlarge a card for 9:16, where the same pixels end up much smaller. */
const UnitScaleContext = createContext(1);
export const UnitScale = UnitScaleContext.Provider;

/**
 * Layout facts for the current canvas. All sizes in the components are written for a
 * 1080px short side and passed through `u`, so 16:9 and 9:16 share one design.
 */
export function useCanvas() {
  const { width, height } = useVideoConfig();
  const scale = (Math.min(width, height) / 1080) * useContext(UnitScaleContext);
  return { width, height, portrait: height > width, u: (px: number) => px * scale };
}

export function useTextStyles() {
  const { fonts, palette } = useTheme();
  const heading: CSSProperties = {
    fontFamily: fonts.heading,
    fontWeight: fonts.headingWeight,
    letterSpacing: fonts.headingTracking,
    textTransform: fonts.uppercaseHeadings ? "uppercase" : "none",
    textWrap: "balance",
    color: palette.text,
  };
  const body: CSSProperties = {
    fontFamily: fonts.body,
    fontWeight: fonts.bodyWeight,
    color: palette.mutedText,
  };
  const numeric: CSSProperties = {
    fontFamily: fonts.numeric,
    fontWeight: fonts.numericWeight,
    fontVariantNumeric: "lining-nums tabular-nums",
    letterSpacing: fonts.numericTracking,
    color: palette.text,
  };
  return { heading, body, numeric };
}
