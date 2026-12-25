import type { Metadata } from "next";
import { HomeLoader } from "@/components/home/home-loader";

export const metadata: Metadata = { title: "Home" };

export default function HomePage() {
  return <HomeLoader />;
}
