import type { Channel, Thread } from "./types";

/** Works on both the server state and the public state: only needs conts and threadOrder. */
type TreeState = { conts: Record<string, Channel | Thread>; threadOrder: string[] };

/** A thread's parent: another thread for a sub-sub-thread, otherwise its channel. */
export const parentOf = (S: TreeState, cid: string): string | null => {
  const c = S.conts[cid];
  if (!c || c.type !== "thread") return null;
  return c.parentId && S.conts[c.parentId] ? c.parentId : c.channelId;
};

/** Parent first, up to the channel. */
export function ancestors(S: TreeState, cid: string): string[] {
  const out: string[] = [];
  let p = parentOf(S, cid);
  while (p && !out.includes(p)) { out.push(p); p = parentOf(S, p); }
  return out;
}

export const childrenOf = (S: TreeState, cid: string): Thread[] =>
  S.threadOrder.map((id) => S.conts[id] as Thread).filter((t) => t && parentOf(S, t.id) === cid);

export function descendants(S: TreeState, cid: string): Thread[] {
  const out: Thread[] = [];
  const walk = (id: string) => { for (const t of childrenOf(S, id)) { out.push(t); walk(t.id); } };
  walk(cid);
  return out;
}

export const depthOf = (S: TreeState, cid: string) => ancestors(S, cid).length;

/**
 * What a chat reads as context: itself, its parents up to the channel (minus any the owner switched
 * off) and everything below it. Siblings and cousins are left out, so a change in one child
 * doesn't leak into the others; a change in a parent reaches all its children.
 */
export function contextIds(S: TreeState, cid: string): Set<string> {
  const c = S.conts[cid];
  const off = new Set(c?.type === "thread" ? c.contextOff || [] : []);
  const ids = new Set<string>([cid]);
  for (const a of ancestors(S, cid)) if (!off.has(a)) ids.add(a);
  for (const d of descendants(S, cid)) ids.add(d.id);
  return ids;
}
