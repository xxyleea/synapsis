"use client";
import { createContext, useContext } from "react";
import type { PublicState } from "@/lib/types";
import type { Item } from "@/lib/decisions";

export type Modal =
  | { type: "merge"; scope: string }
  | { type: "export" }
  | { type: "settings" }
  | { type: "split"; cid: string }
  | { type: "channel" }
  | { type: "handover"; tid: string }
  | { type: "agent"; aid: string }
  | { type: "person"; pid: string }
  | null;

export type ToastKind = "ok" | "info" | "err";
export type Tab = "members" | "memory" | "history";

export interface UI {
  S: PublicState;
  me: string;
  items: Item[];
  view: string; // "home" or a channel / sub-thread id
  go: (view: string) => void;
  gotoMsg: (cid: string, mid: string) => void;
  api: (type: string, payload?: Record<string, unknown>) => Promise<Record<string, unknown>>;
  /** A decision action: on success it celebrates (approvals) or confirms quietly. */
  decide: (type: string, payload: Record<string, unknown>, opts?: { cid?: string; win?: boolean; msg?: string }) => Promise<boolean>;
  setModal: (m: Modal) => void;
  toast: (text: string, kind?: ToastKind) => void;
  burst: (x: number, y: number, n: number) => void;
  flash: string | null;
  sel: Record<string, number>;
  setSel: (id: string, i: number) => void;
  pick: string | null;
  setPick: (id: string | null) => void;
  tab: Tab;
  setTab: (t: Tab) => void;
  freshDecisions: Set<string>;
  /** Split view: a second chat open side by side with the main one. */
  side: string | null;
  openSide: (cid: string) => void;
  closeSide: () => void;
  popCid: string | null; // sidebar badge that just changed
  memBump: boolean; // Memory tab count just grew
}

export const fmtTok = (n: number) => (n < 1000 ? String(n) : n < 1e6 ? `${(n / 1000).toFixed(1)}k` : `${(n / 1e6).toFixed(2)}M`);
export const fmtCost = (n: number) => (n === 0 ? "$0" : n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);

export const UICtx = createContext<UI | null>(null);
export function useUI() {
  const u = useContext(UICtx);
  if (!u) throw new Error("useUI outside the app");
  return u;
}

export const hhmm = (at: number) => new Date(at).toTimeString().slice(0, 5);
export const ONLINE_MS = 70_000;

export function personClass(S: PublicState, id: string) {
  const ids = Object.values(S.people).sort((a, b) => a.joinedAt - b.joinedAt).map((p) => p.id);
  return `c${Math.max(0, ids.indexOf(id)) % 5}`;
}

export function agentIni(S: PublicState, id: string) {
  const a = S.agents[id];
  if (!a) return "AI";
  if (a.builtin === "coordinator") return "✦";
  const first = a.handle.charAt(0).toUpperCase();
  const order = Object.values(S.agents).filter((o) => !o.builtin);
  const earlier = order.slice(0, order.findIndex((o) => o.id === id));
  return earlier.some((o) => o.handle.charAt(0).toUpperCase() === first) ? a.handle.slice(0, 2) : first;
}

export function Avatar({ id, size = "", online }: { id: string; size?: "" | "sm" | "lg"; online?: boolean }) {
  const { S } = useUI();
  if (S.agents[id]) return <div className={`av ai ${size}`}>{agentIni(S, id)}</div>;
  const p = S.people[id];
  return (
    <div className={`av ${size} ${personClass(S, id)}`}>
      {p?.name.charAt(0).toUpperCase() || "?"}
      {online && <span className="dot" />}
    </div>
  );
}

export function Typing() {
  return <span className="typing"><i /><i /><i /></span>;
}

/** Message text with @mentions and a leading /command highlighted. */
export function Fmt({ text }: { text: string }) {
  const { S } = useUI();
  const handles = new Set([...Object.values(S.people).map((p) => p.handle.toLowerCase()), ...Object.values(S.agents).map((a) => a.handle.toLowerCase()), "checkconflict"]);
  const parts = text.split(/(@\w+|^\/[\w-]+)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("@") && handles.has(p.slice(1).toLowerCase()) ? <span key={i} className="men">{p}</span>
        : /^\/[\w-]+$/.test(p) && i === 1 ? <span key={i} className="cmd">{p}</span>
        : <span key={i}>{p}</span>,
      )}
    </>
  );
}

export const Logo = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden>
    <circle cx="5" cy="6" r="2.4" fill="#fff" /><circle cx="15" cy="6" r="2.4" fill="#fff" /><circle cx="10" cy="15" r="2.4" fill="#fff" />
    <path d="M5 6L15 6L10 15Z" stroke="#fff" strokeWidth="1.5" fill="none" />
  </svg>
);

export const COMMANDS = [
  { c: "/goal", a: "what you're doing · budget HK$50k", d: "Set the channel goal and budget" },
  { c: "/split", a: "growth, pricing", d: "Coordinator proposes sub-threads" },
  { c: "/agent", a: "Name task", d: "Add a server-level agent" },
  { c: "/merge", a: "[sub-thread]", d: "Open the merge report" },
  { c: "/export", a: "", d: "Export approved decisions" },
  { c: "/summary", a: "", d: "What happened while I was gone?" },
  { c: "/help", a: "", d: "Show all commands" },
];

export function SideIcon() {
  return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M12 4v16" /></svg>;
}
