import { cn } from "@/lib/utils";
import { getPreset } from "@/remotion/presets";
import { themed } from "@/remotion/theme-of";
import type { EditDirection } from "@/types/direction";

/** The colours a direction stands for: those of its references, or of its look when there are none. */
export function coloursOf({ references, manual }: Pick<EditDirection, "references" | "manual">): { hex: string; share: number }[] {
  const seen = references.flatMap((r) => r.measured?.palette ?? []);
  if (seen.length > 0) return seen.slice(0, 7);
  const { palette } = themed(getPreset(manual.look), manual.theme);
  return [palette.background, palette.text, palette.accent, palette.second ?? palette.accent].map((hex) => ({ hex, share: 0.25 }));
}
/** The picture of a video that is only known by its link. */
export const linkPicture = (url: string | undefined): string | null => { const id = url?.split("v=")[1]; return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null; };
export const picturesOf = ({ references }: Pick<EditDirection, "references">): string[] => references.flatMap((r) => (r.frames.length > 0 ? r.frames.map((f) => f.src) : (linkPicture(r.url) ?? [])));

/** A direction as a card: stills from what it was taken from, over a strip of its colours. */
export function DirectionFace({ direction, className }: { direction: Pick<EditDirection, "references" | "manual">; className?: string }) {
  const pictures = picturesOf(direction);
  // Spread out, so that the four are not from the same minute.
  const shown = pictures.length > 4 ? [0.05, 0.36, 0.64, 0.92].map((at) => pictures[Math.floor(at * pictures.length)]) : pictures;
  const colours = coloursOf(direction);
  const total = colours.reduce((sum, c) => sum + Math.max(0.06, c.share), 0);
  return (
    <span aria-hidden="true" className={cn("relative flex flex-col overflow-hidden bg-field", className)}>
      <span className={cn("grid min-h-0 flex-1 gap-px", shown.length > 1 && "grid-cols-2", shown.length > 2 && "grid-rows-2")}>
        {/* eslint-disable-next-line @next/next/no-img-element -- small stills the app has stored itself */}
        {shown.map((src, i) => <img key={i} src={src} alt="" loading="lazy" className={cn("size-full min-h-0 object-cover", shown.length === 3 && i === 0 && "row-span-2")} onError={(event) => { event.currentTarget.style.visibility = "hidden"; }} />)}
      </span>
      <span className="flex h-[11%] min-h-2 shrink-0">{colours.map((c, i) => <span key={i} style={{ background: c.hex, flexGrow: Math.max(0.06, c.share) / total }} />)}</span>
    </span>
  );
}
