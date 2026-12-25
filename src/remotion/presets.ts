import { PresetThemeSchema, type PresetId, type PresetTheme } from "../types/timeline";

/**
 * The curated looks. Every visual decision a motion component makes comes from here;
 * components never hard-code a colour, a font, a radius or a spring.
 */
const editorialDark: PresetTheme = {
  id: "editorial-dark",
  name: "Editorial Dark",
  description: "Magazine serif on obsidian glass. Composed, precise, quietly expensive.",
  palette: {
    background: "#0B0D12",
    surface: "rgba(13, 16, 23, 0.62)",
    surfaceBorder: "rgba(255, 255, 255, 0.16)",
    text: "#FFFFFF",
    mutedText: "rgba(226, 232, 240, 0.72)",
    accent: "#10B981",
    chartMuted: "rgba(16, 185, 129, 0.4)",
    onAccent: "#04130D",
    track: "rgba(255, 255, 255, 0.14)",
  },
  fonts: {
    heading: "Newsreader",
    body: "Geist",
    numeric: "Newsreader",
    headingWeight: 500,
    bodyWeight: 400,
    numericWeight: 400,
    headingTracking: "-0.02em",
    numericTracking: "-0.03em",
    uppercaseHeadings: false,
  },
  card: {
    style: "glass",
    radius: 22,
    blur: 28,
    shadow: "0 30px 80px rgba(0, 0, 0, 0.45)",
  },
  spring: { damping: 14, stiffness: 160, mass: 1 },
  captionStyle: {
    mode: "underline",
    uppercase: false,
    maxWords: 6,
    fontSize: 50,
    fontWeight: 500,
    color: "#FFFFFF",
    activeColor: "#FFFFFF",
    highlight: "#10B981",
    stroke: false,
  },
  defaultTransition: "fade",
};

const cleanSaasLight: PresetTheme = {
  id: "clean-saas-light",
  name: "Clean SaaS Light",
  description: "Soft ivory cards, crisp ink and one electric indigo. Product-launch polish.",
  palette: {
    background: "#F8F9FB",
    surface: "#FFFFFF",
    surfaceBorder: "rgba(15, 23, 42, 0.07)",
    text: "#0F172A",
    mutedText: "#5B6780",
    accent: "#4F46E5",
    chartMuted: "#BDB9F6",
    onAccent: "#FFFFFF",
    track: "#E7E9F4",
  },
  fonts: {
    heading: "Plus Jakarta Sans",
    body: "Plus Jakarta Sans",
    numeric: "Plus Jakarta Sans",
    headingWeight: 700,
    bodyWeight: 500,
    numericWeight: 800,
    headingTracking: "-0.025em",
    numericTracking: "-0.04em",
    uppercaseHeadings: false,
  },
  card: {
    style: "shadow",
    radius: 34,
    blur: 0,
    shadow: "0 2px 6px rgba(15, 23, 42, 0.08), 0 28px 70px rgba(15, 23, 42, 0.24)",
  },
  spring: { damping: 18, stiffness: 120, mass: 1 },
  captionStyle: {
    mode: "pill",
    uppercase: false,
    maxWords: 5,
    fontSize: 46,
    fontWeight: 700,
    color: "#0F172A",
    activeColor: "#FFFFFF",
    highlight: "#4F46E5",
    stroke: false,
  },
  defaultTransition: "slide",
};

const highEnergyCreator: PresetTheme = {
  id: "high-energy-creator",
  name: "High-Energy Creator",
  description: "Chunky type, amber hits and springs that overshoot. Built to stop the scroll.",
  palette: {
    background: "#111111",
    surface: "#111111",
    surfaceBorder: "#F59E0B",
    text: "#FFFFFF",
    mutedText: "#D9D4CC",
    accent: "#F59E0B",
    chartMuted: "#5E5952",
    onAccent: "#111111",
    track: "rgba(255, 255, 255, 0.16)",
  },
  fonts: {
    heading: "Archivo Black",
    body: "Archivo",
    numeric: "Anton",
    headingWeight: 400,
    bodyWeight: 600,
    numericWeight: 400,
    headingTracking: "-0.01em",
    numericTracking: "0.01em",
    uppercaseHeadings: true,
  },
  card: {
    style: "solid",
    radius: 14,
    blur: 0,
    shadow: "14px 14px 0 rgba(0, 0, 0, 0.55)",
  },
  spring: { damping: 11, stiffness: 220, mass: 1 },
  captionStyle: {
    mode: "pop",
    uppercase: true,
    maxWords: 3,
    fontSize: 88,
    fontWeight: 400,
    color: "#FFFFFF",
    activeColor: "#F59E0B",
    highlight: "#F59E0B",
    stroke: true,
  },
  defaultTransition: "push_cut",
};

export const PRESETS: readonly PresetTheme[] = [
  editorialDark,
  cleanSaasLight,
  highEnergyCreator,
].map((preset) => PresetThemeSchema.parse(preset));

export const DEFAULT_PRESET_ID: PresetId = "editorial-dark";

export function getPreset(id: PresetId): PresetTheme {
  return PRESETS.find((preset) => preset.id === id) ?? PRESETS[0];
}
