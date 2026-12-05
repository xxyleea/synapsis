"use client";
import { useState } from "react";
import { FONTS, getFont, setFont, type Font } from "@/lib/font";

/** Three sample tiles, like Notion's: Default, Serif, Mono. Applies at once, on this device only. */
export function FontPicker() {
  const [cur, setCur] = useState<Font>(getFont);
  return (
    <div className="fontpick" role="radiogroup" aria-label="Font">
      {FONTS.map((f) => (
        <button key={f.id} role="radio" aria-checked={cur === f.id} className={cur === f.id ? "on" : ""} onClick={() => { setFont(f.id); setCur(f.id); }}>
          <span className={`ag ag-${f.id}`}>Ag</span>
          <span className="nm">{f.label}</span>
        </button>
      ))}
    </div>
  );
}
