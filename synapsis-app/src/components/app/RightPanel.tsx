"use client";
import { useEffect, useState } from "react";
import type { Channel } from "@/lib/types";
import { approvedBudget, chanOf, kmoney, money, nameOf, where } from "@/lib/decisions";
import { Avatar, ONLINE_MS, Typing, hhmm, useUI, type Tab } from "./ui";

export function RightPanel({ onClose }: { onClose: () => void }) {
  const ui = useUI();
  const { S, tab } = ui;
  const approved = Object.values(S.findings).filter((f) => f.status === "approved");
  const t = (id: Tab, label: string, c: number) => (
    <button className={`tab ${tab === id ? "on" : ""}`} onClick={() => ui.setTab(id)}>{label}<span className={`c ${id === "memory" && ui.memBump ? "bump" : ""}`}>{c}</span></button>
  );
  return (
    <aside className="rp">
      <div className="tabs">
        {t("members", "Members", Object.keys(S.people).length + Object.keys(S.agents).length)}
        {t("memory", "Memory", approved.length)}
        {t("history", "History", S.history.length)}
        <button className="x" onClick={onClose} aria-label="Close panel">✕</button>
      </div>
      {tab === "members" && <Members />}
      {tab === "memory" && <Memory />}
      {tab === "history" && <History />}
    </aside>
  );
}

function Members() {
  const ui = useUI();
  const { S, me } = ui;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(t); }, []);
  const ppl = Object.values(S.people).sort((a, b) => a.joinedAt - b.joinedAt);
  const online = (p: { id: string; lastSeen: number }) => p.id === me || now - p.lastSeen < ONLINE_MS;
  const owns = (id: string) => Object.values(S.conts).filter((c) => (c.type === "channel" ? c.ownerId === id : c.ownerKind === "person" && c.ownerId === id)).map((c) => (c.type === "thread" ? "↳ " : "#") + c.name);
  const agents = Object.values(S.agents);
  return (
    <>
      <div className="rb">
        <div className="lbl gl">People · {ppl.filter(online).length} online</div>
        {ppl.map((p) => {
          const o = online(p);
          const own = owns(p.id);
          return (
            <div key={p.id} className={`mr ${o ? "" : "off"}`}>
              <Avatar id={p.id} online={o} />
              <div style={{ minWidth: 0 }}>
                <div className="n">{p.name}{p.id === me && <span className="dim" style={{ fontWeight: 500 }}>(you)</span>}</div>
                <div className="s">{p.role ? `${p.role[0].toUpperCase()}${p.role.slice(1)} · ` : ""}{own.length ? `Owns ${own.join(", ")}` : o ? "Online" : "Offline · gets a catch-up on return"}{S.keys[p.id] ? " · own AI key" : ""}</div>
              </div>
            </div>
          );
        })}
        <div className="lbl gl">Agents · {agents.length}</div>
        {agents.map((a) => {
          const typingIn = Object.entries(S.typing).find(([, ids]) => ids.includes(a.id))?.[0];
          const wait = Object.values(S.findings).some((f) => f.author === a.id && (f.status === "draft" || f.status === "skipped"));
          const whereTxt = a.builtin ? "Splits work · whole server" : a.threadId ? where(S, a.threadId) : a.ownerId ? `${nameOf(S, a.ownerId)}'s agent${S.keys[a.ownerId] ? " · their key" : ""}` : "whole server";
          const on = a.replyMode === "relevant";
          return (
            <div key={a.id} className="mr">
              <Avatar id={a.id} />
              <div className="info" onClick={() => ui.setModal({ type: "agent", aid: a.id })} title="Open profile">
                <div className="n">{a.name} <span className="tag">AI</span></div>
                <div className="s">
                  {whereTxt}
                  {typingIn ? <> · writing <Typing /></> : a.status === "paused" ? <span className="badc"> · paused</span> : wait ? " · waiting for a decision" : ""}
                </div>
              </div>
              <span className="tg">{on ? "Joins in" : "On @mention"}<button className={`sw ${on ? "on" : ""}`} aria-label={`${a.name}: ${on ? "joins in when relevant" : "replies on @mention"}`} onClick={async () => {
                const r = await ui.api("setReply", { aid: a.id, mode: on ? "mention" : "relevant" });
                if (r.ok) ui.toast(on ? `${a.name} now replies only when @mentioned.` : `${a.name} will join in when something relevant changes.`, "info");
              }} /></span>
            </div>
          );
        })}
        <div className="note">Every agent reads along. <b style={{ color: "var(--mut)" }}>Joins in</b>: it speaks up when a decision changes its work. <b style={{ color: "var(--mut)" }}>On @mention</b>: it replies only when asked.</div>
      </div>
      <div className="rf"><button className="btn ghost full" onClick={() => ui.setModal({ type: "settings" })}>+ Invite a person or add your agent</button></div>
    </>
  );
}

function Memory() {
  const ui = useUI();
  const { S, view } = ui;
  const ch = view !== "home" && S.conts[view] ? chanOf(S, view) : (S.conts[S.channelOrder[0]] as Channel);
  const dec = Object.values(S.findings).filter((f) => f.status === "approved").sort((a, b) => (b.decidedAt || 0) - (a.decidedAt || 0));
  const outdated = Object.values(S.findings).filter((f) => f.status === "superseded" && f.decidedBy);
  const a = approvedBudget(S, ch.id);
  const cap = ch.caps.budget || 0;
  const dash = cap ? Math.min(1, a / cap) * 119.4 : 0;
  return (
    <>
      <div className="rb">
        {cap > 0 && (
          <div className="bud">
            <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden><circle cx="24" cy="24" r="19" stroke="rgba(255,255,255,.08)" strokeWidth="6" fill="none" /><circle className="v" cx="24" cy="24" r="19" stroke={a > cap ? "#ff5d6c" : "#5ad08a"} strokeWidth="6" fill="none" strokeDasharray={`${dash} 120`} strokeLinecap="round" transform="rotate(-90 24 24)" /></svg>
            <div><div className="big">{money(a, ch.caps.currency)}</div><div className="s">approved of {money(cap, ch.caps.currency)} · #{ch.name}</div></div>
          </div>
        )}
        <div className="lbl gl">Decided · {dec.length} · every agent reads these</div>
        {dec.length ? dec.map((f) => (
          <div key={f.id} className={`dec ${ui.freshDecisions.has(f.id) ? "new" : ""}`}>
            <span className="ck">✓</span>
            <div style={{ minWidth: 0 }}>
              <div className="t">{f.text}{f.amount ? ` · ${kmoney(f.amount, ch.caps.currency)}` : ""}</div>
              <div className="s"><button onClick={() => ui.gotoMsg(f.tid, f.msg)}>{where(S, f.tid)}</button> · {nameOf(S, f.author)} · approved by {nameOf(S, f.decidedBy)}{f.decidedAt ? ` · ${hhmm(f.decidedAt)}` : ""}</div>
            </div>
          </div>
        )) : <div className="note">Nothing decided yet. Approve a proposal and it lands here, shared with every agent.</div>}
        {outdated.length > 0 && (
          <>
            <div className="lbl gl">Outdated</div>
            {outdated.map((f) => <div key={f.id} className="dec old"><span className="ck">✓</span><div><div className="t">{f.text}</div><div className="s">{f.reason || "replaced"}</div></div></div>)}
          </>
        )}
      </div>
      <div className="rf"><button className="btn ghost full" onClick={() => ui.setModal({ type: "export" })}>Export decisions</button><div className="h">Markdown for Discord, Docs or GitHub</div></div>
    </>
  );
}

function History() {
  const ui = useUI();
  const { S } = ui;
  const h = [...S.history].reverse();
  const dot = (a: string) => (a === "approved" ? "" : a === "rejected" ? "r" : ["conflict", "merge", "restore"].includes(a) ? "n" : "g");
  return (
    <>
      <div className="rb">
        <div className="lbl gl">Who did what</div>
        {h.length ? h.map((e, i) => (
          <div key={e.id} className="hi2">
            <div className="rl"><span className={`pt ${dot(e.action)}`} />{i < h.length - 1 && <span className="hl" />}</div>
            <div className="bx">
              <div className="t">{e.text}</div>
              <div className="s">{hhmm(e.at)}</div>
              {i > 0 && <button className="back" onClick={async () => {
                if (!confirm(`Return team memory to how it was at ${hhmm(e.at)}? This is logged too, so you can come back.`)) return;
                const r = await ui.api("restore", { hid: e.id });
                if (r.ok) ui.toast(`Back to ${hhmm(e.at)}. Agents now see that version.`, "info");
              }}>↺ Return to this point</button>}
            </div>
          </div>
        )) : <div className="note">Nothing yet. Every decision is logged here with who made it.</div>}
      </div>
      <div className="rf"><div className="h" style={{ margin: 0 }}>Returning is logged too, so nothing is ever lost.</div></div>
    </>
  );
}
