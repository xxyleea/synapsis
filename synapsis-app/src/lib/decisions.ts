// One list of "things waiting for a decision", shared by the sidebar badges,
// the Home dashboard and the inline chat cards, so they can never disagree.
import type { Card, Channel, Conflict, Finding, Msg, PRCard, PublicState, Thread } from "./types";

export type ClashCard = Card & {
  agent: string;
  tag: string;
  opts: { value: string; by: string; msg: string }[];
  state: string;
  chosen?: number;
  by?: string;
  later?: boolean;
};

interface Base {
  id: string;
  cid: string; // the chat the card lives in (badge goes there)
  deciderId: string | null; // the person who decides; null = anyone
  later: boolean;
  createdAt: number;
}
export type Item =
  | (Base & { kind: "finding"; finding: Finding })
  | (Base & { kind: "conflict"; conflict: Conflict; findings: Finding[] })
  | (Base & { kind: "clash"; msg: Msg; card: ClashCard })
  | (Base & { kind: "pr"; msg: Msg; card: PRCard; part: "copy" | "code" });

export const money = (n: number | null | undefined, cur = "HK$") => (n == null ? "" : `${cur}${Math.round(n).toLocaleString("en-US")}`);
export const kmoney = (n: number, cur = "HK$") => (Math.abs(n) >= 1000 ? `${cur}${+(n / 1000).toFixed(1)}k` : money(n, cur));
export const nameOf = (S: PublicState, id?: string | null) => (id && (S.people[id]?.name || S.agents[id]?.name)) || "Synapsis";
export const chanOf = (S: PublicState, cid: string): Channel => {
  const c = S.conts[cid];
  return (c?.type === "thread" ? S.conts[c.channelId] : c) as Channel;
};
export const threadsOf = (S: PublicState, channelId?: string) =>
  S.threadOrder.map((id) => S.conts[id] as Thread).filter((t) => t && (!channelId || t.channelId === channelId));
export const where = (S: PublicState, cid: string) => {
  const c = S.conts[cid];
  if (!c) return "";
  return c.type === "thread" ? `↳ ${c.name}` : `#${c.name}`;
};

/** Who decides things in this chat: a sub-thread's owner (if a person), otherwise the channel owner. */
export function deciderOf(S: PublicState, cid: string): string | null {
  const c = S.conts[cid];
  if (!c) return null;
  if (c.type === "thread" && c.ownerKind === "person" && S.people[c.ownerId]) return c.ownerId;
  return chanOf(S, cid)?.ownerId || null;
}

/** Budget already approved in the channel, outside the given findings. */
export function approvedBudget(S: PublicState, channelId: string, except: string[] = []) {
  return Object.values(S.findings)
    .filter((f) => f.channelId === channelId && f.tag === "budget" && f.status === "approved" && !except.includes(f.id))
    .reduce((a, f) => a + (f.amount || 0), 0);
}

export function pendingItems(S: PublicState): Item[] {
  const out: Item[] = [];
  const inConflict = new Set<string>();
  for (const c of Object.values(S.conflicts)) {
    if (c.state === "resolved") continue;
    const findings = c.findingIds.map((id) => S.findings[id]).filter(Boolean);
    if (!findings.length) continue;
    findings.forEach((f) => inConflict.add(f.id));
    const ch = S.conts[c.channelId] as Channel;
    out.push({ id: c.id, kind: "conflict", cid: c.channelId, deciderId: S.settings.conflictDecider === "owner" ? ch?.ownerId || null : null, later: c.state === "kept_both", createdAt: c.createdAt, conflict: c, findings });
  }
  for (const f of Object.values(S.findings)) {
    if ((f.status !== "draft" && f.status !== "skipped") || inConflict.has(f.id) || !S.conts[f.tid]) continue;
    out.push({ id: f.id, kind: "finding", cid: f.tid, deciderId: deciderOf(S, f.tid), later: f.status === "skipped", createdAt: f.createdAt, finding: f });
  }
  for (const c of Object.values(S.conts))
    for (const m of c.messages) {
      const card = m.card as ClashCard | null | undefined;
      if (card?.type !== "iconflict" || card.state !== "open") continue;
      out.push({ id: m.id, kind: "clash", cid: m.cid, deciderId: deciderOf(S, m.cid), later: !!card.later, createdAt: m.at, msg: m, card });
    }
  for (const c of Object.values(S.conts))
    for (const m of c.messages) {
      const card = m.card as PRCard | null | undefined;
      if (card?.type !== "code" || card.state !== "open" || c.type !== "thread") continue;
      const copyBy = chanOf(S, c.id)?.ownerId || null;
      if (!card.approvals.copy) out.push({ id: `${m.id}:copy`, kind: "pr", part: "copy", cid: m.cid, deciderId: copyBy, later: false, createdAt: m.at, msg: m, card });
      if (!card.approvals.code) out.push({ id: `${m.id}:code`, kind: "pr", part: "code", cid: m.cid, deciderId: c.ownerKind === "person" ? c.ownerId : copyBy, later: false, createdAt: m.at + 1, msg: m, card });
    }
  const pinned = (i: Item) => (i.kind === "finding" && i.finding.pin ? 1 : 0);
  return out.sort((a, b) => pinned(b) - pinned(a) || a.createdAt - b.createdAt);
}

/** Sidebar badge: `mine` = open items this person decides (orange); `total` = everything waiting here (grey). */
export function countFor(items: Item[], cid: string, me: string) {
  const here = items.filter((i) => i.cid === cid);
  const mine = here.filter((i) => !i.later && isMine(i, me)).length;
  return { mine, total: here.length };
}

/** The one card in a chat that gets the filled button: the oldest one still open (else the oldest saved for later). */
export function chatPrimary(items: Item[], cid: string) {
  const here = items.filter((i) => i.cid === cid);
  return (here.find((i) => !i.later) || here[0])?.id;
}

export const isMine = (i: Item, me: string) => !i.deciderId || i.deciderId === me;

import { isZhUI, tx } from "./i18n";

export function titleOf(S: PublicState, i: Item) {
  if (i.kind === "finding") return i.finding.text;
  if (i.kind === "clash") return tx(`${nameOf(S, i.card.agent)} got two different instructions`, `${nameOf(S, i.card.agent)} 收到了两条不同的指令`);
  if (i.kind === "pr") return `PR #${i.card.pr} · ${i.card.title}`;
  if (i.conflict.kind === "time") return i.conflict.note || tx("Not enough time before launch", "上线前时间不够");
  if (i.conflict.kind === "budget") {
    const names = [...new Set(i.findings.map((f) => (S.conts[f.tid] as Thread)?.name).filter(Boolean))];
    if (isZhUI()) return `${names.join("和")}加起来超出了预算`;
    return `${names.length === 2 ? `${names[0]} and ${names[1]}` : names.join(", ")} don't fit in the budget together`;
  }
  return tx(`Two findings contradict each other${i.conflict.note ? `: ${i.conflict.note}` : ""}`, `两张卡片互相矛盾${i.conflict.note ? `：${i.conflict.note}` : ""}`);
}

export function kindLabel(i: Item): { text: string; cls: "acc" | "bad" } {
  if (i.kind === "finding") return { text: i.finding.options?.length ? tx("Choice", "选择") : tx("Proposal", "提议"), cls: "acc" };
  if (i.kind === "clash") return { text: tx("Instruction clash", "指令冲突"), cls: "bad" };
  if (i.kind === "pr") return { text: i.part === "copy" ? tx("Copy and look", "文案和外观") : tx("Code review", "代码审查"), cls: "acc" };
  if (i.conflict.kind === "time") return { text: tx("Time conflict", "时间冲突"), cls: "bad" };
  return { text: i.conflict.kind === "budget" ? tx("Budget conflict", "预算冲突") : tx("Conflict", "冲突"), cls: "bad" };
}

export type ThreadStatus = "conflict" | "waiting" | "working" | "done" | "idle";
/** Live status of a sub-thread, derived from the same data as the badges. */
export function threadStatus(S: PublicState, items: Item[], tid: string): ThreadStatus {
  const mine = Object.values(S.findings).filter((f) => f.tid === tid);
  const ids = new Set(mine.map((f) => f.id));
  if (Object.values(S.conflicts).some((c) => c.state !== "resolved" && c.findingIds.some((id) => ids.has(id)))) return "conflict";
  if (items.some((i) => i.cid === tid)) return "waiting";
  if ((S.typing[tid] || []).length) return "working";
  if (mine.some((f) => f.status === "approved")) return "done";
  return "idle";
}
export const STATUS_LABEL: Record<ThreadStatus, string> = { conflict: "in conflict", waiting: "waiting on a decision", working: "working", done: "done", idle: "idle" };

/** The model an agent's calls actually use, mirroring the server: its own model, else the model of
 *  the key it runs on (its owner's, else any member's), else the server default. */
export function modelFor(S: PublicState, a: { model: string | null; ownerId: string | null } | null): string {
  if (a?.model) return a.model;
  const who = a?.ownerId && S.keys[a.ownerId] ? a.ownerId : Object.keys(S.keys).find((p) => S.keys[p]);
  return (who && S.models?.[who]) || S.mode.defaultModel;
}
