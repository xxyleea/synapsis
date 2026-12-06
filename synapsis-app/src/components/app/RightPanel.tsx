"use client";
import { useEffect, useRef, useState } from "react";
import type { Channel, Thread } from "@/lib/types";
import { ancestors, contextIds, descendants } from "@/lib/tree";
import { approvedBudget, chanOf, kmoney, money, nameOf, where } from "@/lib/decisions";
import { Avatar, ONLINE_MS, Typing, hhmm, useUI, type Tab } from "./ui";
import { isZhUI, roleTx, tx } from "@/lib/i18n";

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
        {t("members", tx("Members", "成员"), Object.keys(S.people).length + Object.keys(S.agents).length)}
        {t("memory", tx("Memory", "记忆"), approved.length + Object.keys(S.files || {}).length)}
        {t("history", tx("History", "历史"), S.history.length)}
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
        {ids && (hidden > 0 || all) && <div className="scopeh"><span>{all ? tx("Everyone in the server", "空间里的所有人") : tx(`In ${where(S, here!.id)}`, `在 ${where(S, here!.id)}`)}</span><button className="lnk" onClick={() => setAll((x) => !x)}>{all ? tx("Only this chat", "只看这个聊天") : tx(`Show all · ${hidden} more`, `显示全部 · 还有 ${hidden} 个`)}</button></div>}
        <div className="lbl gl">{tx(`People · ${ppl.filter(online).length} online`, `成员 · ${ppl.filter(online).length} 人在线`)}</div>
        {ppl.map((p) => {
          const o = online(p);
          const own = owns(p.id);
          return (
            <div key={p.id} className={`mr ${o ? "" : "off"}`}>
              <Avatar id={p.id} online={o} />
              <div className="info" onClick={() => ui.setModal({ type: "person", pid: p.id })} title="Open profile">
                <div className="n">{p.name}{p.id === me && <span className="dim" style={{ fontWeight: 500 }}>{tx("(you)", "（你）")}</span>}</div>
                <div className="s">{p.role ? `${isZhUI() ? roleTx(p.role) : p.role[0].toUpperCase() + p.role.slice(1)} · ` : ""}{own.length ? tx(`Owns ${own.join(", ")}`, `负责 ${own.join("、")}`) : o ? tx("Online", "在线") : tx("Offline · gets a catch-up on return", "离线 · 回来时会收到进度摘要")}{S.keys[p.id] ? tx(" · own AI key", " · 自带 AI 密钥") : ""}</div>
              </div>
            </div>
          );
        })}
        <div className="lbl gl">{tx("Agents", "智能体")} · {agents.length}</div>
        {agents.map((a) => {
          const typingIn = Object.entries(S.typing).find(([, ids]) => ids.includes(a.id))?.[0];
          const wait = Object.values(S.findings).some((f) => f.author === a.id && (f.status === "draft" || f.status === "skipped"));
          const whereTxt = a.builtin ? tx("Splits work · whole server", "拆分任务 · 整个空间") : a.threadId ? where(S, a.threadId) : a.ownerId ? tx(`${nameOf(S, a.ownerId)}'s agent${S.keys[a.ownerId] ? " · their key" : ""}`, `${nameOf(S, a.ownerId)} 的智能体${S.keys[a.ownerId] ? " · TA 的密钥" : ""}`) : tx("whole server", "整个空间");
          const on = a.replyMode === "relevant";
          return (
            <div key={a.id} className="mr">
              <Avatar id={a.id} />
              <div className="info" onClick={() => ui.setModal({ type: "agent", aid: a.id })} title="Open profile">
                <div className="n">{a.name} <span className="tag">AI</span></div>
                <div className="s">
                  {whereTxt}
                  {typingIn ? <>{tx(" · writing", " · 输入中")} <Typing /></> : a.status === "paused" ? <span className="badc">{tx(" · paused", " · 已暂停")}</span> : wait ? tx(" · waiting for a decision", " · 等待决策") : ""}
                </div>
              </div>
              <span className={`tg ${on ? "keep" : ""}`}>{on ? tx("Joins in", "主动参与") : tx("On @mention", "@ 时回复")}<button className={`sw ${on ? "on" : ""}`} aria-label={`${a.name}: ${on ? "joins in when relevant" : "replies on @mention"}`} onClick={async () => {
                const r = await ui.api("setReply", { aid: a.id, mode: on ? "mention" : "relevant" });
                if (r.ok) ui.toast(on ? tx(`${a.name} now answers outside its sub-thread only when @mentioned.`, `${a.name} 现在只在被 @ 时才在子频道外回复。`) : tx(`${a.name} will also answer in the chats above its sub-thread.`, `${a.name} 也会在上级聊天里回复。`), "info");
              }} /></span>
            </div>
          );
        })}
        {isZhUI()
          ? <div className="note">每个智能体都在旁听。<b style={{ color: "var(--mut)" }}>主动参与</b>：它也会在上级聊天里回复，决策影响到它的工作时会主动修改。<b style={{ color: "var(--mut)" }}>@ 时回复</b>：它在自己的子频道里回复；其他地方只有被 @ 时才回复。</div>
          : <div className="note">Every agent reads along. <b style={{ color: "var(--mut)" }}>Joins in</b>: it also answers in the chats above its sub-thread, and revises when a decision changes its work. <b style={{ color: "var(--mut)" }}>On @mention</b>: it answers in its own sub-thread; anywhere else only when @mentioned.</div>}
      </div>
      <div className="rf quietf"><button className="btn quiet" onClick={() => ui.setModal({ type: "settings" })}>{tx("+ Invite or add an agent", "+ 邀请成员或添加智能体")}</button></div>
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
            <div><div className="big">{money(a, ch.caps.currency)}</div><div className="s">{tx(`approved of ${money(cap, ch.caps.currency)}`, `已批准，预算 ${money(cap, ch.caps.currency)}`)} · #{ch.name}</div></div>
          </div>
        )}
        {here?.type === "thread" && <ContextList t={here as Thread} />}
        <div className="lbl gl">{tx("Decided", "已决定")} · {dec.length} · {ctx ? tx(`what ↳ ${here!.name} reads`, `↳ ${here!.name} 读取的内容`) : tx("every agent reads these", "所有智能体都会读取")}</div>
        {dec.length ? dec.map((f) => (
          <div key={f.id} className={`dec ${ui.freshDecisions.has(f.id) ? "new" : ""}`}>
            <span className="ck">✓</span>
            <div style={{ minWidth: 0 }}>
              <div className="t">{f.text}{f.amount ? ` · ${kmoney(f.amount, ch.caps.currency)}` : ""}</div>
              <div className="s"><button onClick={() => ui.gotoMsg(f.tid, f.msg)}>{where(S, f.tid)}</button> · {nameOf(S, f.author)} · {tx(`approved by ${nameOf(S, f.decidedBy)}`, `${nameOf(S, f.decidedBy)} 批准`)}{f.decidedAt ? ` · ${hhmm(f.decidedAt)}` : ""}</div>
            </div>
          </div>
        )) : <div className="note">{tx("Nothing decided yet. Approve a proposal and it lands here, shared with every agent.", "还没有决定任何事。批准一个提议，它就会出现在这里，并与所有智能体共享。")}</div>}
        <MemoryFiles ctx={ctx} />
        {outdated.length > 0 && (
          <>
            <div className="lbl gl">{tx("Outdated", "已过时")}</div>
            {outdated.map((f) => <div key={f.id} className="dec old"><span className="ck">✓</span><div><div className="t">{f.text}</div><div className="s">{f.reason || tx("replaced", "已替换")}</div></div></div>)}
          </>
        )}
      </div>
      <div className="rf quietf"><button className="btn quiet" onClick={() => ui.setModal({ type: "export" })}>{tx("Export decisions ↓", "导出决策 ↓")}</button><div className="h">Markdown</div></div>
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
        <div className="lbl gl">{tx("Who did what", "谁做了什么")}</div>
        {h.length ? h.map((e, i) => (
          <div key={e.id} className="hi2">
            <div className="rl"><span className={`pt ${dot(e.action)}`} />{i < h.length - 1 && <span className="hl" />}</div>
            <div className="bx">
              <div className="t">{e.text}</div>
              <div className="s">{hhmm(e.at)}</div>
              {i > 0 && <button className="back" onClick={async () => {
                if (!confirm(tx(`Return team memory to how it was at ${hhmm(e.at)}? This is logged too, so you can come back.`, `把团队记忆恢复到 ${hhmm(e.at)} 的状态？这一步也会记录，之后还能回来。`))) return;
                const r = await ui.api("restore", { hid: e.id });
                if (r.ok) ui.toast(tx(`Back to ${hhmm(e.at)}. Agents now see that version.`, `已回到 ${hhmm(e.at)}。智能体现在看到的是那个版本。`), "info");
              }}>↺ {tx("Return to this point", "回到这一步")}</button>}
            </div>
          </div>
        )) : <div className="note">{tx("Nothing yet. Every decision is logged here with who made it.", "还没有记录。每项决策都会记在这里，并注明是谁做的。")}</div>}
      </div>
      <div className="rf"><div className="h" style={{ margin: 0 }}>{tx("Returning is logged too, so nothing is ever lost.", "回退也会被记录，什么都不会丢。")}</div></div>
    </>
  );
}

const TEXT_EXT = /\.(md|markdown|txt|csv|tsv|json|html?|xml|ya?ml|js|ts|tsx|jsx|py|sql|log)$/i;
const kb = (n: number) => (n < 1000 ? tx(`${n} chars`, `${n} 字符`) : tx(`${(n / 1000).toFixed(n < 10000 ? 1 : 0)}k chars`, `${(n / 1000).toFixed(n < 10000 ? 1 : 0)}k 字符`));

/** Files and notes in team memory: every agent reads them with each call. */
/** Which parent chats this sub-thread's agent reads. Siblings are never read. */
function ContextList({ t }: { t: Thread }) {
  const ui = useUI();
  const { S } = ui;
  const ups = ancestors(S, t.id);
  const off = new Set(t.contextOff || []);
  return (
    <div className="ctxl">
      <div className="lbl gl">{tx(`Context · what ↳ ${t.name} reads`, `上下文 · ↳ ${t.name} 读取的内容`)}</div>
      <div className="cx on"><span className="nm">{tx(`↳ ${t.name} and its sub-threads`, `↳ ${t.name} 及其子频道`)}</span><span className="tg keep">{tx("always", "始终")}</span></div>
      {ups.map((id) => (
        <div key={id} className={`cx ${off.has(id) ? "" : "on"}`}>
          <span className="nm">{where(S, id)}</span>
          <span className="tg keep">{off.has(id) ? tx("Off", "关闭") : tx("Reads it", "读取")}<button className={`sw ${off.has(id) ? "" : "on"}`} aria-label={`${where(S, id)}: ${off.has(id) ? "not read" : "read"} by ↳ ${t.name}`} onClick={() => ui.api("setContext", { tid: t.id, id, on: off.has(id) })} /></span>
        </div>
      ))}
      <div className="note sm">{tx("Parents' decisions reach every sub-thread below them. A sub-thread's own decisions don't reach its siblings.", "上级的决策会传到下面每个子频道。子频道自己的决策不会传给同级。")}</div>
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
      if (r.ok) ui.toast(tx(`${f.name} is in team memory${r.cut ? " (cut to the first 60k characters)" : ""}. Every agent reads it.`, `${f.name} 已存入团队记忆${r.cut ? "（只保留前 6 万字符）" : ""}。所有智能体都会读取。`));
    }
  }
  async function saveNote() {
    if (!note) return;
    const r = await ui.api("addFile", { name: note.name.trim() || "Note", text: note.text, kind: "note", scope: forHere && here ? here.id : null });
    if (r.ok) { setNote(null); ui.toast(tx("Note saved to team memory.", "笔记已存入团队记忆。")); }
  }

  return (
    <div
      className={`files ${drag ? "drag" : ""}`}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) upload(e.dataTransfer.files); }}
    >
      <div className="lbl gl">{tx("Files and notes", "文件和笔记")} · {files.length} · {ctx && here ? tx(`what ${where(S, here.id)} reads`, `${where(S, here.id)} 读取的内容`) : tx("every agent reads these", "所有智能体都会读取")}</div>
      {files.map((f) => (
        <div key={f.id} className={`fil ${f.outdated ? "old" : ""}`}>
          <span className="fi">{f.kind === "note" ? "✎" : "▤"}</span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="t" title={f.text.slice(0, 400)}>{f.name}</div>
            <div className="s">{f.scope && S.conts[f.scope] ? tx(`${where(S, f.scope)} only · `, `仅 ${where(S, f.scope)} · `) : ""}{kb(f.size)} · {nameOf(S, f.addedBy)} · {hhmm(f.at)}{f.outdated ? tx(" · paused, agents skip it", " · 已暂停，智能体会跳过") : ""}</div>
          </div>
          <span className="tg keep" title={f.outdated ? "Agents skip this file. Turn on to use it again." : "Agents read this file with every reply. Turn off to pause it without deleting it."}>{f.outdated ? tx("Paused", "已暂停") : tx("Agents read it", "智能体读取")}<button className={`sw ${f.outdated ? "" : "on"}`} aria-label={`${f.name}: ${f.outdated ? "paused" : "agents read it"}`} onClick={() => ui.api("outdatedFile", { id: f.id })} /></span>
          <button className="rm" aria-label={`Remove ${f.name}`} onClick={() => ui.api("removeFile", { id: f.id })}>×</button>
        </div>
      ))}
      {!files.length && !note && <div className="note">{tx("Drop a brief, spec, survey or data file here. Agents use it as context, next to the approved decisions.", "把简报、需求、调研或数据文件拖到这里。智能体会把它和已批准的决策一起当作背景。")}</div>}
      {note ? (
        <div className="nform">
          <input className="inp" placeholder="Title, e.g. Interview notes" value={note.name} onChange={(e) => setNote({ ...note, name: e.target.value })} autoFocus />
          <textarea className="inp" rows={5} placeholder="Paste text, notes or a PDF's contents" value={note.text} onChange={(e) => setNote({ ...note, text: e.target.value })} />
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}><button className="btn sm" onClick={saveNote}>{tx("Save note", "保存笔记")}</button><button className="lnk" onClick={() => setNote(null)}>{tx("Cancel", "取消")}</button></div>
        </div>
      ) : (
        <div className="facts">
          <button className="btn ghost sm" onClick={() => input.current?.click()}>{tx("Upload file", "上传文件")}</button>
          <button className="btn ghost sm" onClick={() => setNote({ name: "", text: "" })}>{tx("Add a note", "添加笔记")}</button>
          {here && <label className="for" title="Who reads what you add next"><select value={forHere ? "here" : "all"} onChange={(e) => setForHere(e.target.value === "here")}><option value="all">{tx("For the whole team", "给整个团队")}</option><option value="here">{tx(`For ${where(S, here.id)} and below`, `给 ${where(S, here.id)} 及以下`)}</option></select></label>}
          <input ref={input} type="file" multiple hidden accept=".md,.markdown,.txt,.csv,.tsv,.json,.html,.htm,.xml,.yaml,.yml,.js,.ts,.tsx,.jsx,.py,.sql,.log,text/*" onChange={(e) => { if (e.target.files) upload(e.target.files); e.target.value = ""; }} />
        </div>
      )}
    </div>
  );
}
