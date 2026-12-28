import { themed } from "@/remotion/theme-of";
import { getPreset } from "@/remotion/presets";
import { typeface } from "@/remotion/typefaces";
import { cn } from "@/lib/utils";
import type { BrandTemplate } from "@/types/template";

/** A template as a card: its ground, its logo and its type. Nothing here plays, so a page full of them costs nothing. */
export function TemplateFace({ template, className }: { template: Pick<BrandTemplate, "look" | "theme" | "logo" | "show" | "name">; className?: string }) {
  const { palette, fonts } = themed(getPreset(template.look), template.theme);
  const face = template.theme?.heading ? typeface(template.theme.heading, 700) : { fontFamily: fonts.heading, fontWeight: fonts.headingWeight };
  const words = template.show || template.name;
  return (
    <span aria-hidden="true" className={cn("relative flex items-center justify-center overflow-hidden @container", className)} style={{ background: palette.background, color: palette.text }}>
      <span className="flex max-w-[82%] flex-col items-center gap-[4cqw]">
        {/* eslint-disable-next-line @next/next/no-img-element -- someone's own logo, any shape, as it is */}
        {template.logo ? <img src={template.logo} alt="" className="max-h-[22cqw] max-w-[52cqw] object-contain" /> : null}
        <span className="line-clamp-2 text-center text-balance" style={{ ...face, fontSize: template.logo ? "7cqw" : "11cqw", lineHeight: 1.05, letterSpacing: fonts.headingTracking, textTransform: fonts.uppercaseHeadings ? "uppercase" : undefined }}>{words}</span>
      </span>
      <span className="absolute inset-x-0 bottom-0 flex h-[4cqw]"><span className="flex-[3]" style={{ background: palette.accent }} /><span className="flex-1" style={{ background: palette.second ?? palette.text }} /></span>
    </span>
  );
}
