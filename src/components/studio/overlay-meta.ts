import { AppWindow, ArrowDownRight, AudioLines, BadgeCheck, BookOpenText, ChartColumnBig, ChartLine, ChartPie, ChartSpline, Hash, Heading, GalleryHorizontalEnd, ImageIcon, Images, Keyboard, ListChecks, MapPinned, ListOrdered, MessageSquare, PanelsTopLeft, PencilLine, Quote, Scale, Shapes, Sparkles, SunMedium, Timer, Type, UserRound, UserRoundPlus, Video, Wallpaper, WandSparkles, WholeWord, type LucideIcon } from "lucide-react";
import { graphicDef } from "@/remotion/graphics";
import type { MotionCategory } from "@/remotion/graphics/define";
import type { OverlayBlock, OverlayType } from "@/types/timeline";

const ICONS: Record<OverlayType, LucideIcon> = {
  stat_counter: Hash, bar_chart: ChartColumnBig, donut_chart: ChartPie, lower_third: UserRound, progress_steps: ListOrdered, kinetic_quote: Quote, broll_card: Images,
  title_card: Heading, text: Type, line_chart: ChartLine, comparison: Scale, checklist: ListChecks, callout: ArrowDownRight, social: UserRoundPlus, message: MessageSquare,
  countdown: Timer, typewriter: Keyboard, media: ImageIcon, annotation: Shapes, motion: Sparkles, adjustment: WandSparkles,
};
const MOTION_ICONS: Record<MotionCategory, LucideIcon> = {
  "Text effects": WholeWord, Reading: BookOpenText, Pictures: GalleryHorizontalEnd, Brand: BadgeCheck, Glass: PanelsTopLeft, Data: ChartSpline, Maps: MapPinned, Sketch: PencilLine, Accents: SunMedium, Story: ListOrdered, Mockups: AppWindow, Camera: Video, Sound: AudioLines, Social: UserRoundPlus, Backdrops: Wallpaper,
};
export const overlayIcon = (overlay: OverlayBlock): LucideIcon =>
  overlay.type === "motion" ? (MOTION_ICONS[graphicDef(overlay.props.kind)?.category as MotionCategory] ?? Sparkles) : ICONS[overlay.type];
