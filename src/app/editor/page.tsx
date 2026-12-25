import type { Metadata } from "next";
import { StudioLoader } from "@/components/editor/studio-loader";

export const metadata: Metadata = { title: "Studio" };

export default function EditorPage() {
  return <StudioLoader />;
}
