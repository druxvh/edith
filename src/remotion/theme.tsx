import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import { useVideoConfig } from "remotion";
import type { PresetTheme, StyleOverride } from "../types/timeline";

const ThemeContext = createContext<PresetTheme | null>(null);

export function ThemeProvider({ theme, children }: { theme: PresetTheme; children: ReactNode }) {
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

/** Applies one graphic's own colours on top of the look. */
export function StyledTheme({ style, children }: { style: StyleOverride | undefined; children: ReactNode }) {
  const theme = useTheme();
  if (!style) return children;
  const { accent, surface, text } = style;
  const palette = {
    ...theme.palette,
    ...(accent && { accent, chartMuted: `color-mix(in srgb, ${accent} 45%, ${theme.palette.track})`, ...(theme.card.style === "solid" && { surfaceBorder: accent }) }),
    ...(surface && { surface, background: surface }),
    ...(text && { text, mutedText: `color-mix(in srgb, ${text} 72%, transparent)` }),
  };
  return <ThemeContext.Provider value={{ ...theme, palette }}>{children}</ThemeContext.Provider>;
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
  const base = Math.min(width, height) / 1080;
  const scale = base * useContext(UnitScaleContext);
  return {
    width,
    height,
    /** Square and taller frames stack the speaker above the cards instead of beside them. */
    portrait: height >= width,
    /** One design pixel, ignoring any enlargement of the card around it. */
    unit: base,
    u: (px: number) => px * scale,
  };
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
