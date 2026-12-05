"use client";
import { useEffect, useRef, useState } from "react";
import type { Channel, Thread } from "@/lib/types";
import { modelFor, money, nameOf } from "@/lib/decisions";
import { Avatar, SideIcon, fmtCost, fmtTok, useUI } from "./ui";
import { childrenOf, descendants } from "@/lib/tree";
import { isMine } from "@/lib/decisions";

function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("mousedown", h);
    window.addEventListener("keydown", k);
    return () => { window.removeEventListener("mousedown", h); window.removeEventListener("keydown", k); };
  }, [open, close]);
  return ref;
}

const SplitIcon = () => <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden><path d="M3 2v4a3 3 0 0 0 3 3h7M3 6v8M10 6l3 3-3 3" /></svg>;
const MergeIcon = () => <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden><path d="M3 2v3a4 4 0 0 0 4 4h0a4 4 0 0 1 4 4v1M13 2v3a4 4 0 0 1-4 4M9 12l2 2 2-2" /></svg>;

/** Decisions settled vs. still open, counted the way Home and the badges count them.
 *  Home: the ones you decide. A channel or sub-thread: everything in it and below it. */
function Progress({ cid }: { cid: string | null }) {
  const { S, me, items } = useUI();
  const scope = cid ? new Set([cid, ...descendants(S, cid).map((d) => d.id)]) : null;
  const inScope = (id: string) => !scope || scope.has(id);
  const open = items.filter((i) => inScope(i.cid) && (scope || isMine(i, me))).length;
  const conflicted = new Set(Object.values(S.conflicts).flatMap((c) => c.findingIds));
  const settledFindings = Object.values(S.findings).filter((f) =>
    (f.status === "approved" || f.status === "rejected") && f.decidedBy && !conflicted.has(f.id) && inScope(f.tid) && (scope || f.decidedBy === me)).length;
  const settledConflicts = Object.values(S.conflicts).filter((c) =>
    c.state === "resolved" && inScope(c.channelId) && (scope || c.resolvedBy === me)).length;
  const done = settledFindings + settledConflicts, total = done + open;
  if (!total) return null;
  return (
    <span className="prog" title={`${done} of ${total} decisions settled${open ? ` · ${open} still open` : " · ready to merge"}`}>
      <span className="bar"><i style={{ width: `${Math.round((done / total) * 100)}%` }} /></span>
      <span><b>{done}/{total}</b> settled</span>
    </span>
  );
}

/** Token count for the whole server, with a breakdown per agent. */
function TokenMeter() {
  const ui = useUI();
  const { S } = ui;
  const [open, setOpen] = useState(false);
  const [bump, setBump] = useState(false);
  const ref = useOutside(open, () => setOpen(false));
  const u = S.usage;
  const prev = useRef(u.tokens);
  useEffect(() => {
    if (u.tokens === prev.current) return;
    prev.current = u.tokens;
    setBump(true);
    const t = window.setTimeout(() => setBump(false), 700);
    return () => window.clearTimeout(t);
  }, [u.tokens]);
  const live = S.mode.ai === "live";
  const pct = Math.min(100, (u.calls / Math.max(1, S.mode.cap)) * 100);
  const rows = Object.entries(u.byAgent || {}).sort((a, b) => b[1].tokens - a[1].tokens);
  return (
    <div style={{ position: "relative" }} ref={ref}>
      <button className={`tok ${bump ? "bump" : ""}`} onClick={() => setOpen((v) => !v)} aria-expanded={open} title="Model usage for this server">
        <span className={`ld ${u.lastError ? "err" : live ? "live" : ""}`} />
        <span><b>{fmtTok(u.tokens)}</b> tokens</span>
        {u.cost > 0 && <span>· {fmtCost(u.cost)}</span>}
        <span className="mt"><i style={{ width: `${pct}%` }} /></span>
      </button>
      {open && (
        <div className="pop">
          <h4>Model usage</h4>
          <div className="mut" style={{ fontSize: 12 }}>{live ? "Agents are live on aicodewith.ai." : "Scripted replies: no model key yet, so this costs nothing."}</div>
          <div className="row3">
            <div><b>{fmtTok(u.tokens)}</b><span>tokens</span></div>
            <div><b>{fmtCost(u.cost)}</b><span>cost</span></div>
            <div><b>{u.calls}<span className="dim" style={{ fontSize: 12 }}>/{S.mode.cap}</span></b><span>model calls</span></div>
          </div>
          <div className="lbl" style={{ marginBottom: 4 }}>By agent</div>
          {rows.length ? rows.map(([id, r]) => (
            <div key={id} className="ag">
              <Avatar id={S.agents[id] ? id : "coordinator"} size="sm" />
              <span>{S.agents[id]?.name || "Coordinator"}</span>
              <span className="v">{fmtTok(r.tokens)} · {r.calls} call{r.calls === 1 ? "" : "s"}{r.cost ? ` · ${fmtCost(r.cost)}` : ""}</span>
            </div>
          )) : <div className="mut" style={{ fontSize: 12, padding: "4px 0" }}>No model calls yet.</div>}
          <div className="bar thin" title={`${u.calls} of ${S.mode.cap} calls`}><i className="p" style={{ width: `${pct}%` }} /></div>
          <div className="bl"><span>Call cap for this server</span><span>{Math.max(0, S.mode.cap - u.calls)} left</span></div>
          <div className="meta">
            <span>Model: <span className="mono">{modelFor(S, null)}</span>{Object.keys(S.keys).length ? (S.keys[ui.me] ? " · on your key" : " · on a teammate's key") : S.mode.serverKey ? " · server key" : ""}</span>
            <span>Storage: {S.mode.storage === "supabase" ? "Supabase (saved)" : "local memory (resets on restart)"}</span>
            {u.lastError && <span className="e">Last call failed: {u.lastError}</span>}
          </div>
          <div style={{ marginTop: 14 }}>
            <button className="btn ghost sm full" onClick={() => { setOpen(false); ui.setModal({ type: "settings" }); }}>{S.keys[ui.me] ? "Manage your key and agents" : "Add your aicodewith.ai key"}</button>
          </div>
        </div>
      )}
    </div>
  );
}

export function TopBar({ onSide, onPanel }: { onSide: () => void; onPanel: () => void }) {
  const ui = useUI();
  const { S, view } = ui;
  const [more, setMore] = useState(false);
  const moreRef = useOutside(more, () => setMore(false));
  const c = view === "home" ? null : S.conts[view];

  let title: React.ReactNode = "Home";
  let desc = "Everything that needs you, across all threads";
  if (c?.type === "channel") {
    title = <><span className="dim">#</span> {c.name}</>;
    desc = [c.goal || "No goal yet · type /goal", c.ownerId ? `owner ${nameOf(S, c.ownerId)}` : ""].filter(Boolean).join(" · ");
  } else if (c?.type === "thread") {
    const t = c as Thread;
    const ch = S.conts[t.channelId] as Channel;
    const spent = Object.values(S.findings).filter((f) => f.tid === t.id && f.status === "approved" && f.tag === "budget").reduce((a, f) => a + (f.amount || 0), 0);
    title = <><span className="dim">↳</span> {t.name}</>;
    desc = [t.task, `owner ${nameOf(S, t.ownerId)}`, t.deadline ? `due ${t.deadline}` : "", t.agents.map((a) => S.agents[a]?.name).filter(Boolean).join(", "), spent ? `${money(spent, ch?.caps.currency)} approved` : ""].filter(Boolean).join(" · ");
  }

  return (
    <div className="top">
      {c ? <button className="tbtn icon mobile back" onClick={onSide} aria-label="Back to chats">‹</button> : <button className="tbtn icon mobile menu1" onClick={onSide} aria-label="Channels">☰</button>}
      <span className="n">{title}</span>
      <span className="d">{desc}</span>
      <div className="tools">
        <Progress cid={c ? c.id : null} />
        <TokenMeter />
        {c && (
          <button className="tbtn" onClick={() => ui.setModal({ type: "split", cid: c.id })} title={c.type === "channel" ? "Split this channel into sub-threads, each with an owner and an agent" : "Split this sub-thread into smaller sub-threads. They read its decisions; their own stay with them."}><SplitIcon /><span className="lb">Split</span></button>
        )}
        {c && (c.type === "thread" || childrenOf(ui.S, c.id).some((t) => !t.merged)) && (
          <button className={`tbtn sbs ${ui.side ? "on" : ""}`} onClick={() => {
            if (ui.side) return ui.closeSide();
            if (c.type === "thread") return ui.openSide(c.id);
            const t = childrenOf(ui.S, c.id).find((x) => !x.merged);
            if (t) ui.openSide(t.id);
          }} title={ui.side ? "Close the side by side view" : c.type === "thread" ? "Open this sub-thread side by side with its parent" : "Open a sub-thread side by side with this channel"}><SideIcon /><span className="lb">{ui.side ? "Close split" : "Side by side"}</span></button>
        )}
        {c && (
          <button className="tbtn" onClick={() => ui.setModal({ type: "merge", scope: c.id })} title={c.type === "thread" ? "Merge this sub-thread's decisions" : "Wrap up the channel and merge every sub-thread"}><MergeIcon /><span className="lb">Merge</span></button>
        )}
        {c && (
          <div style={{ position: "relative" }} ref={moreRef}>
            <button className="tbtn icon" onClick={() => setMore((v) => !v)} aria-label="More" aria-expanded={more}>⋯</button>
            {more && (
              <div className="menu" role="menu" style={{ right: 0, top: 40 }}>
                {c.type === "thread" && <button onClick={() => { setMore(false); ui.setModal({ type: "handover", tid: c.id }); }}>Hand over this sub-thread</button>}
                {c.type === "thread" && (c as Thread).agents[0] && <button onClick={() => { setMore(false); ui.setModal({ type: "agent", aid: (c as Thread).agents[0] }); }}>Agent profile</button>}
                <button onClick={() => { setMore(false); ui.setModal({ type: "export" }); }}>Export decisions</button>
                <button onClick={() => { setMore(false); ui.api("send", { cid: c.id, text: "/summary" }); }}>Catch me up</button>
                <hr />
                <button onClick={() => { setMore(false); navigator.clipboard?.writeText(`${window.location.origin}/s/${S.slug}`); ui.toast("Invite link copied.", "info"); }}>Copy invite link</button>
              </div>
            )}
          </div>
        )}
        <button className="tbtn icon mobile r" onClick={onPanel} aria-label="Members, memory and history">☷</button>
      </div>
    </div>
  );
}
