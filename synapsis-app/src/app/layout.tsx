import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Source_Serif_4 } from "next/font/google";
import { FONT_BOOT } from "@/lib/font";
import { SIDE_BOOT } from "@/lib/sideWidth";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const serif = Source_Serif_4({ subsets: ["latin"], variable: "--font-serif", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", weight: ["500", "600", "700"], display: "swap" });

export const metadata: Metadata = {
  title: "Synapsis · Fire together. Wire together.",
  description: "One live room where people and AI agents work side by side, and every approved decision becomes shared memory.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: FONT_BOOT sets data-font on <html> before React loads.
    <html lang="en" className={`${inter.variable} ${serif.variable} ${mono.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: FONT_BOOT + SIDE_BOOT }} /></head>
      <body>{children}</body>
    </html>
  );
}
