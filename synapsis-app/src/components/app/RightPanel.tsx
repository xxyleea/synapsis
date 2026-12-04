"use client";
import { useEffect, useRef, useState } from "react";
import type { Channel, Thread } from "@/lib/types";
import { ancestors, contextIds, descendants } from "@/lib/tree";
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
        {t("memory", "Memory", approved.length + Object.keys(S.files || {}).length)}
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
  const { S, me, view } = ui;
  const [all, setAll] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(t); }, []);
  // Only who's relevant to the open chat: the chats it reads (itself, its parents, its sub-threads)
  const here = view !== "home" && S.conts[view] ? S.conts[view] : null;
  const ids = !here ? null : here.type === "thread" ? contextIds(S, here.id) : new Set([here.id, ...descendants(S, here.id).map((t) => t.id)]);
  const pplIn = new Set<string>();
  if (ids) for (const id of ids) {
    const c = S.conts[id];
    if (!c) continue;
    if (c.type === "channel") { if (c.ownerId) pplIn.add(c.ownerId); } else { if (c.ownerKind === "person") pplIn.add(c.ownerId); c.people.forEach((p) => pplIn.add(p)); }
    if (id === here!.id) c.messages.forEach((m) => { if (m.atype === "person" && m.author) pplIn.add(m.author); });
  }
  const scoped = !!ids && !all;
  const allPpl = Object.values(S.people).sort((a, b) => a.joinedAt - b.joinedAt);
  const ppl = scoped ? allPpl.filter((p) => pplIn.has(p.id) || p.id === me) : allPpl;
  const online = (p: { id: string; lastSeen: number }) => p.id === me || now - p.lastSeen < ONLINE_MS;
  const owns = (id: string) => Object.values(S.conts).filter((c) => (c.type === "channel" ? c.ownerId === id : c.ownerKind === "person" && c.ownerId === id)).map((c) => (c.type === "thread" ? "↳ " : "#") + c.name);
  const allAgents = Object.values(S.agents);
  const agents = scoped ? allAgents.filter((a) => a.builtin || (a.threadId ? ids!.has(a.threadId) : false)) : allAgents;
  const hidden = allPpl.length - ppl.length + allAgents.length - agents.length;
  return (
    <>
      <div className="rb">
        {ids && (hidden > 0 || all) && <div className="scopeh"><span>{all ? "Everyone in the server" : `In ${where(S, here!.id)}`}</span><button className="lnk" onClick={() => setAll((x) => !x)}>{all ? "Only this chat" : `Show all · ${hidden} more`}</button></div>}
        <div className="lbl gl">People · {ppl.filter(online).length} online</div>
        {ppl.map((p) => {
          const o = online(p);
          const own = owns(p.id);
          return (
            <div key={p.id} className={`mr ${o ? "" : "off"}`}>
              <Avatar id={p.id} online={o} />
              <div className="info" onClick={() => ui.setModal({ type: "person", pid: p.id })} title="Open profile">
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
              <span className={`tg ${on ? "keep" : ""}`}>{on ? "Joins in" : "On @mention"}<button className={`sw ${on ? "on" : ""}`} aria-label={`${a.name}: ${on ? "joins in when relevant" : "replies on @mention"}`} onClick={async () => {
                const r = await ui.api("setReply", { aid: a.id, mode: on ? "mention" : "relevant" });
                if (r.ok) ui.toast(on ? `${a.name} now answers outside its sub-thread only when @mentioned.` : `${a.name} will also answer in the chats above its sub-thread.`, "info");
              }} /></span>
            </div>
          );
        })}
        <div className="note">Every agent reads along. <b style={{ color: "var(--mut)" }}>Joins in</b>: it also answers in the chats above its sub-thread, and revises when a decision changes its work. <b style={{ color: "var(--mut)" }}>On @mention</b>: it answers in its own sub-thread; anywhere else only when @mentioned.</div>
      </div>
      <div className="rf quietf"><button className="btn quiet" onClick={() => ui.setModal({ type: "settings" })}>+ Invite or add an agent</button></div>
    </>
  );
}

function Memory() {
  const ui = useUI();
  const { S, view } = ui;
  const ch = view !== "home" && S.conts[view] ? chanOf(S, view) : (S.conts[S.channelOrder[0]] as Channel);
  const here = view !== "home" && S.conts[view] ? S.conts[view] : null;
  const ctx = here?.type === "thread" ? contextIds(S, here.id) : null;
  const dec = Object.values(S.findings).filter((f) => f.status === "approved" && (!ctx || ctx.has(f.tid))).sort((a, b) => (b.decidedAt || 0) - (a.decidedAt || 0));
  const outdated = Object.values(S.findings).filter((f) => f.status === "superseded" && f.decidedBy);
  const a = approvedBudget(S, ch.id);
  const cap = ch.caps.budget || 0;
  const dash = cap ? Math.min(1, a / cap) * 119.4 : 0;
  return (
    <>
      <div className="rb">
        {cap > 0 && (
          <div className="bud">
            <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden><circle cx="24" cy="24" r="19" stroke="rgba(255,255,255,.08)" strokeWidth="6" fill="none" /><circle className="v" cx="24" cy="24" r="19" stroke={a > cap ? "#cf7c83" : "#9a9aa2"} strokeWidth="6" fill="none" strokeDasharray={`${dash} 120`} strokeLinecap="round" transform="rotate(-90 24 24)" /></svg>
            <div><div className="big">{money(a, ch.caps.currency)}</div><div className="s">approved of {money(cap, ch.caps.currency)} · #{ch.name}</div></div>
          </div>
        )}
        {here?.type === "thread" && <ContextList t={here as Thread} />}
        <div className="lbl gl">Decided · {dec.length} · {ctx ? `what ↳ ${here!.name} reads` : "every agent reads these"}</div>
        {dec.length ? dec.map((f) => (
          <div key={f.id} className={`dec ${ui.freshDecisions.has(f.id) ? "new" : ""}`}>
            <span className="ck">✓</span>
            <div style={{ minWidth: 0 }}>
              <div className="t">{f.text}{f.amount ? ` · ${kmoney(f.amount, ch.caps.currency)}` : ""}</div>
              <div className="s"><button onClick={() => ui.gotoMsg(f.tid, f.msg)}>{where(S, f.tid)}</button> · {nameOf(S, f.author)} · approved by {nameOf(S, f.decidedBy)}{f.decidedAt ? ` · ${hhmm(f.decidedAt)}` : ""}</div>
            </div>
          </div>
        )) : <div className="note">Nothing decided yet. Approve a proposal and it lands here, shared with every agent.</div>}
        <MemoryFiles ctx={ctx} />
        {outdated.length > 0 && (
          <>
            <div className="lbl gl">Outdated</div>
            {outdated.map((f) => <div key={f.id} className="dec old"><span className="ck">✓</span><div><div className="t">{f.text}</div><div className="s">{f.reason || "replaced"}</div></div></div>)}
          </>
        )}
      </div>
      <div className="rf quietf"><button className="btn quiet" onClick={() => ui.setModal({ type: "export" })}>Export decisions ↓</button><div className="h">Markdown</div></div>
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

const TEXT_EXT = /\.(md|markdown|txt|csv|tsv|json|html?|xml|ya?ml|js|ts|tsx|jsx|py|sql|log)$/i;
const kb = (n: number) => (n < 1000 ? `${n} chars` : `${(n / 1000).toFixed(n < 10000 ? 1 : 0)}k chars`);

/** Files and notes in team memory: every agent reads them with each call. */
/** Which parent chats this sub-thread's agent reads. Siblings are never read. */
function ContextList({ t }: { t: Thread }) {
  const ui = useUI();
  const { S } = ui;
  const ups = ancestors(S, t.id);
  const off = new Set(t.contextOff || []);
  return (
    <div className="ctxl">
      <div className="lbl gl">Context · what ↳ {t.name} reads</div>
      <div className="cx on"><span className="nm">↳ {t.name} and its sub-threads</span><span className="tg keep">always</span></div>
      {ups.map((id) => (
        <div key={id} className={`cx ${off.has(id) ? "" : "on"}`}>
          <span className="nm">{where(S, id)}</span>
          <span className="tg keep">{off.has(id) ? "Off" : "Reads it"}<button className={`sw ${off.has(id) ? "" : "on"}`} aria-label={`${where(S, id)}: ${off.has(id) ? "not read" : "read"} by ↳ ${t.name}`} onClick={() => ui.api("setContext", { tid: t.id, id, on: off.has(id) })} /></span>
        </div>
      ))}
      <div className="note sm">Parents&apos; decisions reach every sub-thread below them. A sub-thread&apos;s own decisions don&apos;t reach its siblings.</div>
    </div>
  );
}

function MemoryFiles({ ctx }: { ctx: Set<string> | null }) {
  const ui = useUI();
  const { S, view } = ui;
  const here = view !== "home" && S.conts[view] ? S.conts[view] : null;
  const [forHere, setForHere] = useState(false);
  const files = Object.values(S.files || {}).filter((f) => !ctx || !f.scope || ctx.has(f.scope)).sort((a, b) => b.at - a.at);
  const input = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<{ name: string; text: string } | null>(null);
  const [drag, setDrag] = useState(false);

  async function upload(list: FileList | File[]) {
    for (const f of Array.from(list)) {
      if (!TEXT_EXT.test(f.name) && !f.type.startsWith("text/")) { ui.toast(`${f.name}: text files only for now (.md, .txt, .csv, .json…). Paste PDFs as a note.`, "err"); continue; }
      if (f.size > 2_000_000) { ui.toast(`${f.name} is too big (2 MB max).`, "err"); continue; }
      const r = await ui.api("addFile", { name: f.name, text: await f.text(), kind: "file", scope: forHere && here ? here.id : null });
      if (r.ok) ui.toast(`${f.name} is in team memory${r.cut ? " (cut to the first 60k characters)" : ""}. Every agent reads it.`);
    }
  }
  async function saveNote() {
    if (!note) return;
    const r = await ui.api("addFile", { name: note.name.trim() || "Note", text: note.text, kind: "note", scope: forHere && here ? here.id : null });
    if (r.ok) { setNote(null); ui.toast("Note saved to team memory."); }
  }

  return (
    <div
      className={`files ${drag ? "drag" : ""}`}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) upload(e.dataTransfer.files); }}
    >
      <div className="lbl gl">Files and notes · {files.length} · {ctx && here ? `what ${where(S, here.id)} reads` : "every agent reads these"}</div>
      {files.map((f) => (
        <div key={f.id} className={`fil ${f.outdated ? "old" : ""}`}>
          <span className="fi">{f.kind === "note" ? "✎" : "▤"}</span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="t" title={f.text.slice(0, 400)}>{f.name}</div>
            <div className="s">{f.scope && S.conts[f.scope] ? `${where(S, f.scope)} only · ` : ""}{kb(f.size)} · {nameOf(S, f.addedBy)} · {hhmm(f.at)}{f.outdated ? " · paused, agents skip it" : ""}</div>
          </div>
          <span className="tg keep" title={f.outdated ? "Agents skip this file. Turn on to use it again." : "Agents read this file with every reply. Turn off to pause it without deleting it."}>{f.outdated ? "Paused" : "Agents read it"}<button className={`sw ${f.outdated ? "" : "on"}`} aria-label={`${f.name}: ${f.outdated ? "paused" : "agents read it"}`} onClick={() => ui.api("outdatedFile", { id: f.id })} /></span>
          <button className="rm" aria-label={`Remove ${f.name}`} onClick={() => ui.api("removeFile", { id: f.id })}>×</button>
        </div>
      ))}
      {!files.length && !note && <div className="note">Drop a brief, spec, survey or data file here. Agents use it as context, next to the approved decisions.</div>}
      {note ? (
        <div className="nform">
          <input className="inp" placeholder="Title, e.g. Interview notes" value={note.name} onChange={(e) => setNote({ ...note, name: e.target.value })} autoFocus />
          <textarea className="inp" rows={5} placeholder="Paste text, notes or a PDF's contents" value={note.text} onChange={(e) => setNote({ ...note, text: e.target.value })} />
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}><button className="btn sm" onClick={saveNote}>Save note</button><button className="lnk" onClick={() => setNote(null)}>Cancel</button></div>
        </div>
      ) : (
        <div className="facts">
          <button className="btn ghost sm" onClick={() => input.current?.click()}>Upload file</button>
          <button className="btn ghost sm" onClick={() => setNote({ name: "", text: "" })}>Add a note</button>
          {here && <label className="for" title="Who reads what you add next"><select value={forHere ? "here" : "all"} onChange={(e) => setForHere(e.target.value === "here")}><option value="all">For the whole team</option><option value="here">For {where(S, here.id)} and below</option></select></label>}
          <input ref={input} type="file" multiple hidden accept=".md,.markdown,.txt,.csv,.tsv,.json,.html,.htm,.xml,.yaml,.yml,.js,.ts,.tsx,.jsx,.py,.sql,.log,text/*" onChange={(e) => { if (e.target.files) upload(e.target.files); e.target.value = ""; }} />
        </div>
      )}
    </div>
  );
}
