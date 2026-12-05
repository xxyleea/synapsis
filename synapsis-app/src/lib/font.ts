"use client";
// The reading font, like Notion's: Default (sans), Serif or Mono. Saved per browser and applied
// as <html data-font="…">; globals.css swaps --sans for it. layout.tsx applies it before first paint.
export type Font = "default" | "serif" | "mono";
export const FONTS: { id: Font; label: string }[] = [
  { id: "default", label: "Default" },
  { id: "serif", label: "Serif" },
  { id: "mono", label: "Mono" },
];
const KEY = "synapsis.font";

export function getFont(): Font {
  if (typeof window === "undefined") return "default";
  const v = localStorage.getItem(KEY);
  return v === "serif" || v === "mono" ? v : "default";
}

export function setFont(f: Font) {
  localStorage.setItem(KEY, f);
  if (f === "default") delete document.documentElement.dataset.font;
  else document.documentElement.dataset.font = f;
}

/** Runs inline in <head> so the saved font shows on first paint, without a flash of Default. */
export const FONT_BOOT = `try{var f=localStorage.getItem("${KEY}");if(f==="serif"||f==="mono")document.documentElement.dataset.font=f}catch(e){}`;
