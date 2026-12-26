import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import { useVideoConfig } from "remotion";
import type { PresetTheme, StyleOverride, TypefaceId } from "../types/timeline";
import { typeface } from "./typefaces";

const ThemeContext = createContext<PresetTheme | null>(null);

export function ThemeProvider({ theme, children }: { theme: PresetTheme; children: ReactNode }) {
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

/** One typeface for everything a graphic says, bold for headings and numbers. */
function fontsFrom(id: TypefaceId): Partial<PresetTheme["fonts"]> {
  const bold = typeface(id, 700);
  const plain = typeface(id, 500);
  return { heading: bold.fontFamily, headingWeight: bold.fontWeight, body: plain.fontFamily, bodyWeight: plain.fontWeight, numeric: bold.fontFamily, numericWeight: bold.fontWeight, headingTracking: "-0.02em", numericTracking: "-0.02em" };
}

/** Applies one graphic's own colours and typeface on top of the look. */
export function StyledTheme({ style, children }: { style: StyleOverride | undefined; children: ReactNode }) {
  const theme = useTheme();
  if (!style) return children;
  const { accent, surface, text, font } = style;
  const palette = {
    ...theme.palette,
    ...(accent && { accent, chartMuted: `color-mix(in srgb, ${accent} 45%, ${theme.palette.track})`, ...(theme.card.style === "solid" && { surfaceBorder: accent }) }),
    ...(surface && { surface, background: surface }),
    ...(text && { text, mutedText: `color-mix(in srgb, ${text} 72%, transparent)` }),
  };
  return <ThemeContext.Provider value={{ ...theme, palette, fonts: font ? { ...theme.fonts, ...fontsFrom(font) } : theme.fonts }}>{children}</ThemeContext.Provider>;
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
  // This serif is drawn small for its size. Matching capitals keeps it as loud as the other looks' headings.
  const small = fonts.heading === "Instrument Serif" ? { fontSizeAdjust: "cap-height 0.8" } : undefined;
  const heading: CSSProperties = {
    ...small,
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
    ...small,
    fontFamily: fonts.numeric,
    fontWeight: fonts.numericWeight,
    fontVariantNumeric: "lining-nums tabular-nums",
    letterSpacing: fonts.numericTracking,
    color: palette.text,
  };
  return { heading, body, numeric };
}
