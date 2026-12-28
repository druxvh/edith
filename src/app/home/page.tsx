import type { Metadata } from "next";
import { existsSync } from "node:fs";
import path from "node:path";
import { HomeLoader } from "@/components/home/home-loader";
import { DEMOS } from "@/data/demos";

export const metadata: Metadata = { title: "Home" };

/** Finished videos whose recording is there. One of somebody else's is not part of the repository. */
const demos = () => DEMOS.filter(({ footage }) => !footage || existsSync(path.join(/* turbopackIgnore: true */ process.cwd(), "public", footage))).map(({ id }) => id);

export default function HomePage() {
  return <HomeLoader demos={demos()} />;
}
