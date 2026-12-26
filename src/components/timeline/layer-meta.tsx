import { AudioLines, Captions, Film, ImageIcon, Mic, Music, Shapes, Type, WandSparkles, type LucideIcon, type LucideProps } from "lucide-react";
import { kindOfRole } from "@/lib/edl/layers";
import { LAYER_ROLES, type Layer, type LayerKind, type LayerRole } from "@/types/timeline";

const KIND_ICONS: Record<LayerKind, LucideIcon> = { graphics: Shapes, captions: Captions, video: Film, sound: Music };
export const ROLE_ICONS: Record<LayerRole, LucideIcon> = { graphics: Shapes, text: Type, media: ImageIcon, effects: WandSparkles, music: Music, voice: Mic, sound: AudioLines };
export function LayerIcon({ layer, ...props }: { layer: Pick<Layer, "kind" | "role"> } & LucideProps) {
  const Icon = layer.role ? ROLE_ICONS[layer.role] : KIND_ICONS[layer.kind];
  return <Icon aria-hidden="true" {...props} />;
}

/** What each sort of layer is for, in the words of the picker. */
export const ROLE_HINTS: Record<LayerRole, string> = {
  graphics: "Anything: charts, titles, motion graphics",
  text: "Words over the picture",
  media: "B-roll, photos and logos",
  effects: "Changes everything behind it",
  music: "Songs and beds",
  voice: "Recordings of a voice",
  sound: "Hits, whooshes and clicks",
};
export const DRAWN_ROLES = LAYER_ROLES.filter((role) => kindOfRole(role) === "graphics");
export const HEARD_ROLES = LAYER_ROLES.filter((role) => kindOfRole(role) === "sound");
