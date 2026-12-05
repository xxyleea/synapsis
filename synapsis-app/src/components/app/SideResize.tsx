"use client";
// Drag the right edge of the channel list to resize it. The width is saved per browser in
// localStorage and set as --sidew on <html>; layout.tsx applies it before first paint (SIDE_BOOT).
// Double-click the edge to reset. Desktop and tablet only: on phones the list is a full-screen tab.
import { useRef } from "react";

import { SIDE_DEFAULT, SIDE_KEY as KEY, SIDE_MAX, SIDE_MIN } from "@/lib/sideWidth";

function apply(w: number) {
  document.documentElement.style.setProperty("--sidew", `${w}px`);
}

function current(): number {
  const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--sidew"));
  return Number.isFinite(v) ? v : SIDE_DEFAULT;
}

export function SideResize() {
  const drag = useRef<{ x: number; w: number } | null>(null);

  function down(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, w: current() };
    document.body.classList.add("resizing");
  }
  function move(e: React.PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    apply(Math.round(Math.min(SIDE_MAX, Math.max(SIDE_MIN, drag.current.w + e.clientX - drag.current.x))));
  }
  function up() {
    if (!drag.current) return;
    drag.current = null;
    document.body.classList.remove("resizing");
    try { localStorage.setItem(KEY, String(current())); } catch {}
  }
  function reset() {
    apply(SIDE_DEFAULT);
    try { localStorage.removeItem(KEY); } catch {}
  }
  function key(e: React.KeyboardEvent<HTMLDivElement>) {
    const step = e.shiftKey ? 40 : 10;
    const d = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
    if (!d) return;
    e.preventDefault();
    const w = Math.min(SIDE_MAX, Math.max(SIDE_MIN, current() + d));
    apply(w);
    try { localStorage.setItem(KEY, String(w)); } catch {}
  }

  return (
    <div
      className="sidegrip"
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the channel list"
      aria-valuemin={SIDE_MIN}
      aria-valuemax={SIDE_MAX}
      tabIndex={0}
      title="Drag to resize · double-click to reset"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onDoubleClick={reset}
      onKeyDown={key}
    />
  );
}
