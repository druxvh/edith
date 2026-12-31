import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Geist_Mono, Instrument_Sans, Playfair_Display } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { COMFORT_SCRIPT } from "@/store/comfort-script";
import "./globals.css";

const instrument = Instrument_Sans({ variable: "--font-instrument", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
/** The typeface of the wordmark, for the one line in which Edith speaks first. */
const wordmark = Playfair_Display({ variable: "--font-wordmark", subsets: ["latin"], style: "italic", weight: "400", preload: false });

export const metadata: Metadata = {
  title: { default: "Edith", template: "%s · Edith" },
  description: "Edit talking-head video with an AI first cut, motion graphics and full manual control.",
};

export const viewport: Viewport = { themeColor: "#070708", colorScheme: "dark" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The script below writes the chosen text size and contrast onto this element before React sees it.
    <html lang="en" suppressHydrationWarning className={`dark ${instrument.variable} ${mono.variable} ${wordmark.variable} h-full antialiased`}>
      <head><script dangerouslySetInnerHTML={{ __html: COMFORT_SCRIPT }} /></head>
      <body className="min-h-full">
        <TooltipProvider delayDuration={450}>{children}</TooltipProvider>
        <Toaster position="bottom-center" />
      </body>
    </html>
  );
}
