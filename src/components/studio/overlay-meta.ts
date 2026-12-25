import { ArrowDownRight, ChartBar, ChartColumnBig, ChartLine, ChartPie, Hash, Heading, ImageIcon, Images, Keyboard, ListChecks, ListOrdered, MessageSquare, Quote, Scale, Shapes, Timer, Type, UserRound, UserRoundPlus, type LucideIcon } from "lucide-react";
import type { OverlayBlock, OverlayType } from "@/types/timeline";

export const OVERLAY_META: Record<OverlayType, { name: string; icon: LucideIcon }> = {
  stat_counter: { name: "Stat", icon: Hash },
  bar_chart: { name: "Bar chart", icon: ChartColumnBig },
  donut_chart: { name: "Donut chart", icon: ChartPie },
  lower_third: { name: "Lower third", icon: UserRound },
  progress_steps: { name: "Steps", icon: ListOrdered },
  kinetic_quote: { name: "Kinetic title", icon: Quote },
  broll_card: { name: "Visual with caption", icon: Images },
  title_card: { name: "Title", icon: Heading },
  text: { name: "Text", icon: Type },
  line_chart: { name: "Line chart", icon: ChartLine },
  comparison: { name: "Before and after", icon: Scale },
  checklist: { name: "Checklist", icon: ListChecks },
  callout: { name: "Callout", icon: ArrowDownRight },
  social: { name: "Social prompt", icon: UserRoundPlus },
  message: { name: "Comment", icon: MessageSquare },
  countdown: { name: "Countdown", icon: Timer },
  typewriter: { name: "Typewriter", icon: Keyboard },
  media: { name: "Media", icon: ImageIcon },
  annotation: { name: "Mark", icon: Shapes },
};
export const ROW_CHART_ICON = ChartBar;

/** The words a person would use to point at this graphic. */
export function overlayLabel(overlay: OverlayBlock): string {
  switch (overlay.type) {
    case "stat_counter": {
      const { prefix = "", value, suffix = "", label } = overlay.props;
      return `${prefix}${value}${suffix} ${label}`;
    }
    case "lower_third":
      return overlay.props.heading;
    case "kinetic_quote":
      return overlay.props.quote;
    case "text":
    case "typewriter":
    case "callout":
    case "message":
      return overlay.props.text;
    case "social":
      return `${overlay.props.action} ${overlay.props.handle}`;
    case "countdown":
      return `Countdown from ${overlay.props.from}`;
    case "media":
      return overlay.props.kind === "video" ? "Video" : "Picture";
    case "annotation":
      return overlay.props.shape.charAt(0).toUpperCase() + overlay.props.shape.slice(1);
    default:
      return overlay.props.title;
  }
}
