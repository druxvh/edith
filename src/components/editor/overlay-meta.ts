import { ChartBar, ChartPie, Hash, ImageIcon, ListChecks, Quote, UserRound, type LucideIcon } from "lucide-react";
import type { OverlayBlock, OverlayType } from "@/types/timeline";

export const OVERLAY_META: Record<OverlayType, { name: string; icon: LucideIcon }> = {
  stat_counter: { name: "Stat", icon: Hash },
  bar_chart: { name: "Bar chart", icon: ChartBar },
  donut_chart: { name: "Donut chart", icon: ChartPie },
  lower_third: { name: "Lower third", icon: UserRound },
  progress_steps: { name: "Steps", icon: ListChecks },
  kinetic_quote: { name: "Kinetic title", icon: Quote },
  broll_card: { name: "B-roll card", icon: ImageIcon },
};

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
    default:
      return overlay.props.title;
  }
}
