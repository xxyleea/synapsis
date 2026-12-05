"use client";
// Interface language: English or Simplified Chinese. A choice made with the 中文 / EN toggle is saved
// per browser; without one, a room follows its own language (a /try?lang=zh room opens in Chinese).
// Strings sit next to their English in the components: tx("Approve", "批准").
import { useEffect, useSyncExternalStore } from "react";

export type Lang = "en" | "zh";
const KEY = "synapsis.lang";
const subs = new Set<() => void>();
let cur: Lang = "en";

function pref(): Lang | null {
  if (typeof window === "undefined") return null;
  const v = localStorage.getItem(KEY);
  return v === "zh" || v === "en" ? v : null;
}

export function setLang(l: Lang) {
  localStorage.setItem(KEY, l);
  subs.forEach((f) => f());
}

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** The language to show. Call it once near the top of a tree; every tx() below it follows. */
export function useLang(roomLang?: Lang | null): Lang {
  const p = useSyncExternalStore(subscribe, pref, () => null);
  const l = applyLang(p || roomLang || "en");
  useEffect(() => { document.documentElement.lang = l === "zh" ? "zh-CN" : "en"; }, [l]);
  return l;
}
/** Sets the language every tx() below this render reads; rendering goes parent first, so children see it. */
function applyLang(l: Lang) { cur = l; return l; }

export const isZhUI = () => cur === "zh";
export const tx = (en: string, zh: string) => (cur === "zh" ? zh : en);

/** Finding kinds, as the agents label them. */
export const kindTx = (k: string) => (cur === "zh" ? ({ Recommendation: "建议", Decision: "决策", Risk: "风险", "Open question": "待解问题", Note: "备注" } as Record<string, string>)[k] || k : k);

/** People's roles in the demo. */
export const roleTx = (r: string) => (cur === "zh" ? ({ marketing: "市场", developer: "开发" } as Record<string, string>)[r] || r : r);

/** The 中文 / EN switch. */
export function LangToggle({ className = "" }: { className?: string }) {
  useSyncExternalStore(subscribe, pref, () => null); // re-render on change; App sets cur
  const l = cur;
  return (
    <button className={`langt ${className}`} onClick={() => setLang(l === "zh" ? "en" : "zh")} title={l === "zh" ? "Switch to English" : "切换到中文"} aria-label={l === "zh" ? "Switch to English" : "切换到中文"}>
      <span className={l === "zh" ? "on" : ""}>中</span><span className={l === "en" ? "on" : ""}>EN</span>
    </button>
  );
}
