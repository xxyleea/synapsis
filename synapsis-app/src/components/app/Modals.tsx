"use client";
import { useEffect, useMemo, useState } from "react";
import { FontPicker } from "./FontPicker";
import type { Channel, Finding, PublicState, Thread } from "@/lib/types";
import { approvedBudget, chanOf, isMine, modelFor, money, nameOf, threadsOf, titleOf, where } from "@/lib/decisions";
import { KindChip } from "./DecisionCard";
import { childrenOf, descendants, parentOf } from "@/lib/tree";
import { Avatar, ONLINE_MS, hhmm, useUI, type Modal } from "./ui";
import { isZhUI, tx } from "@/lib/i18n";

function Overlay({ children, narrow }: { children: React.ReactNode; narrow?: boolean }) {
  const ui = useUI();
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && ui.setModal(null);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [ui]);
  return (
    <div className="ov" onMouseDown={(e) => e.target === e.currentTarget && ui.setModal(null)}>
      <div className={`mx ${narrow ? "narrow" : ""}`} role="dialog" aria-modal="true">{children}</div>
    </div>
  );
}

export function Modals({ modal }: { modal: Modal }) {
  if (!modal) return null;
  switch (modal.type) {
    case "split": return <SplitModal cid={modal.cid} />;
    case "channel": return <ChannelModal />;
    case "merge": return <MergeModal scope={modal.scope} />;
    case "export": return <ExportModal />;
    case "settings": return <SettingsModal />;
    case "handover": return <HandoverModal tid={modal.tid} />;
    case "agent": return <AgentModal aid={modal.aid} />;
    case "person": return <PersonModal pid={modal.pid} />;
  }
}

// ------------------------------------------------------------------ split
export function SplitModal({ cid }: { cid: string }) {
  const ui = useUI();
  const { S, me } = ui;
  const ch = chanOf(S, cid);
  const target = S.conts[cid] || ch;
  const nested = target.type === "thread";
  const ppl = Object.values(S.people).sort((a, b) => a.joinedAt - b.joinedAt);
  const has = (n: string) => threadsOf(S, ch.id).some((t) => t.name === n);
  const first = !nested && S.template === "demo" && !has("growth") && !has("pricing")
    ? [{ name: "growth", task: "growth", owner: S.people.lia ? "lia" : me, deadline: "Fri" }, { name: "pricing", task: "pricing", owner: S.people.utku ? "utku" : me, deadline: "Fri" }, { name: "build", task: "build", owner: S.people.utku ? "utku" : me, deadline: "Fri" }]
    : !nested && S.template === "build" && threadsOf(S, ch.id).length === 0 && ch.caps.budget
    ? [
        { name: "ideation", task: "ideation: the problem, who has it and the idea we build", owner: me, deadline: "Sat 12:00" },
        { name: "business-model", task: "business model: who pays, how much, and how we test it", owner: me, deadline: "Sat 18:00" },
        { name: "pitch-deck", task: "pitch deck: the story, slides and demo video for judging", owner: ppl.find((p) => p.id !== me)?.id || me, deadline: "Sun 10:00" },
        { name: "build", task: "build: the working prototype we demo on stage", owner: ppl.find((p) => p.id !== me)?.id || me, deadline: "Sun 10:00" },
      ]
    : [{ name: "", task: "", owner: me, deadline: "" }, { name: "", task: "", owner: ppl[1]?.id || me, deadline: "" }];
  const [rows, setRows] = useState(first);
  const [busy, setBusy] = useState(false);
  const set = (i: number, k: "name" | "task" | "owner" | "deadline", v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const ready = rows.filter((r) => r.name.trim());
  async function create() {
    setBusy(true);
    const r = await ui.api("split", { cid: target.id, items: ready.map((x) => ({ ...x, task: x.task.trim() || x.name })) });
    setBusy(false);
    if (r.ok) {
      ui.setModal(null);
      ui.toast(tx(`Created ${ready.map((x) => "↳ " + x.name.trim().toLowerCase().replace(/\s+/g, "-")).join(", ")}. Agents are starting.`, `已创建 ${ready.map((x) => "↳ " + x.name.trim().toLowerCase().replace(/\s+/g, "-")).join("、")}，智能体开始工作。`));
    }
  }
  return (
    <Overlay>
      <h2>{tx("Split", "拆分")} {nested ? `↳ ${target.name}` : `#${ch.name}`}</h2>
      <div className="mut">{isZhUI() ? (nested ? `每个新子频道都位于 ↳ ${target.name} 之下，各有负责人和智能体。它们会读取 ↳ ${target.name} 和频道的决策；它们自己的决定只留在自己那里，不会传给同级。` : `每个子频道都有一位负责人和自己的智能体。智能体提出的方案由负责人批准。${ch.goal ? `目标：${ch.goal}。` : ""}`) : nested
        ? `Each new sub-thread sits under ↳ ${target.name}, with its own owner and agent. They read ↳ ${target.name}'s decisions and the channel's; what they decide stays with them and doesn't reach their siblings.`
        : `Each sub-thread gets an owner and its own agent. The owner approves what the agent proposes.${ch.goal ? ` Goal: ${ch.goal}.` : ""}`}</div>
      <div className="srow h"><span>{tx("Sub-thread", "子频道")}</span><span className="tk">{tx("What the agent works on", "智能体负责的内容")}</span><span>{tx("Owner", "负责人")}</span><span>{tx("Due", "截止")}</span><span /></div>
      {rows.map((r, i) => (
        <div key={i} className="srow">
          <input className="inp" value={r.name} placeholder={i === 0 ? "research" : "build"} onChange={(e) => set(i, "name", e.target.value)} autoFocus={i === 0} aria-label="Sub-thread name" />
          <input className="inp tk" value={r.task} placeholder={r.name ? `${r.name}` : "e.g. pricing for launch month"} onChange={(e) => set(i, "task", e.target.value)} aria-label="Task" />
          <select className="inp" value={r.owner} onChange={(e) => set(i, "owner", e.target.value)} aria-label="Owner">
            {ppl.map((p) => <option key={p.id} value={p.id}>{p.name}{p.id === me ? tx(" (you)", "（你）") : ""}</option>)}
          </select>
          <input className="inp" value={r.deadline} placeholder={tx("optional", "可选")} onChange={(e) => set(i, "deadline", e.target.value)} aria-label="Deadline" />
          <button className="rm" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} aria-label="Remove" disabled={rows.length < 2}>×</button>
        </div>
      ))}
      <div style={{ display: "flex", gap: 18, marginTop: 12 }}>
        {rows.length < 6 && <button className="lnk" onClick={() => setRows((x) => [...x, { name: "", task: "", owner: me, deadline: "" }])}>{tx("+ Add a sub-thread", "+ 添加子频道")}</button>}
        <button className="lnk" onClick={() => { ui.setModal(null); ui.api("send", { cid: target.id, text: "/split" }); ui.toast(tx(`Coordinator is drafting a split in ${nested ? "↳ " : "#"}${target.name}.`, `协调智能体正在为 ${nested ? "↳ " : "#"}${target.name} 起草拆分方案。`), "info"); ui.go(target.id); }}>{tx("Let Coordinator suggest one", "让协调智能体建议")}</button>
      </div>
      <div className="mf">
        <button className="lnk" onClick={() => ui.setModal(null)}>{tx("Cancel", "取消")}</button>
        <button className="btn lg" disabled={!ready.length || busy} onClick={create}>{tx(`Create ${ready.length || ""} sub-thread${ready.length === 1 ? "" : "s"}`, `创建 ${ready.length || ""} 个子频道`)}</button>
      </div>
    </Overlay>
  );
}

// ------------------------------------------------------------------ new channel
export function ChannelModal() {
  const ui = useUI();
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [busy, setBusy] = useState(false);
  async function create() {
    setBusy(true);
    const r = await ui.api("createChannel", { name, goal });
    setBusy(false);
    if (r.ok && typeof r.id === "string") { ui.setModal(null); ui.go(r.id); ui.toast(tx(`#${name.trim().toLowerCase().replace(/\s+/g, "-")} is ready. Split it when you are.`, `#${name.trim().toLowerCase().replace(/\s+/g, "-")} 已就绪，准备好就可以拆分。`)); }
  }
  return (
    <Overlay>
      <h2>{tx("New channel", "新建频道")}</h2>
      <div className="mut">{tx("A top-level space with its own goal and owner (you). Split it into sub-threads, and those into smaller ones.", "一个顶层空间，有自己的目标和负责人（你）。可以拆成子频道，子频道还能再拆。")}</div>
      <label className="fld">{tx("Name", "名称")}<input className="inp" value={name} placeholder="e.g. fundraising" autoFocus onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && name.trim()) create(); }} /></label>
      <label className="fld">{tx("Goal (optional)", "目标（可选）")}<input className="inp" value={goal} placeholder="e.g. Raise a pre-seed round · budget HK$20k" onChange={(e) => setGoal(e.target.value)} /></label>
      <div className="mf">
        <button className="lnk" onClick={() => ui.setModal(null)}>{tx("Cancel", "取消")}</button>
        <button className="btn lg" disabled={!name.trim() || busy} onClick={create}>{tx("Create channel", "创建频道")}</button>
      </div>
    </Overlay>
  );
}

// ------------------------------------------------------------------ merge report
export function MergeModal({ scope }: { scope: string }) {
  const ui = useUI();
  const { S, me } = ui;
  const target = S.conts[scope] || threadsOf(S).find((t) => t.name.toLowerCase() === scope.toLowerCase()) || S.conts[S.channelOrder[0]];
  const isThread = target.type === "thread";
  const ch = chanOf(S, target.id);
  const hasKids = childrenOf(S, target.id).length > 0;
  // a chat with sub-threads gathers them into itself; a leaf sub-thread folds into its parent
  const into = isThread && !hasKids ? parentOf(S, target.id) || ch.id : target.id;
  const ts = isThread && !hasKids ? [target as Thread] : descendants(S, target.id);
  const intoLabel = (S.conts[into]?.type === "thread" ? "↳ " : "#") + (S.conts[into]?.name || ch.name);
  const cids = new Set([target.id, ...ts.map((t) => t.id)]);
  const all = ts.flatMap((t) => t.findings.map((id) => S.findings[id])).filter(Boolean) as Finding[];
  const kept = all.filter((f) => f.status === "approved");
  const notKept = all.filter((f) => f.status === "rejected");
  const openAll = ui.items.filter((i) => cids.has(i.cid));
  const inConflict = openAll.filter((i) => i.kind === "conflict" || i.kind === "clash");
  const open = openAll.filter((i) => i.kind === "finding" || i.kind === "pr");
  const [choice, setChoice] = useState<Record<string, "keep" | "reject" | "later">>({});
  const [back, setBack] = useState<Record<string, boolean>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const label = isThread ? `↳ ${target.name}` : `#${target.name}`;
  const ch1 = (f: Finding) => choice[f.id] || (f.suggest?.verdict === "keep" ? "keep" : f.suggest?.verdict === "reject" ? "reject" : "later");
  const openF = open.filter((i) => i.kind === "finding" && isMine(i, me)).map((i) => (i as Extract<typeof i, { kind: "finding" }>).finding);
  const backIds = Object.keys(back).filter((k) => back[k]);
  const src = (f: Finding) => <span className="src" onClick={() => ui.gotoMsg(f.tid, f.msg)}>{where(S, f.tid)} · {nameOf(S, f.author)}</span>;
  const tick = (f: Finding) => <label className="s" style={{ display: "flex", gap: 6, alignItems: "center", whiteSpace: "nowrap", cursor: "pointer" }}><input type="checkbox" checked={!!back[f.id]} onChange={(e) => setBack({ ...back, [f.id]: e.target.checked })} />{tx("send back", "退回")}</label>;

  async function merge() {
    setBusy(true);
    const keep = openF.filter((f) => ch1(f) === "keep").map((f) => f.id);
    const rej = openF.filter((f) => ch1(f) === "reject").map((f) => f.id);
    if (keep.length) await ui.api("approveMany", { fids: keep });
    if (rej.length) await ui.api("rejectMany", { fids: rej });
    const keptN = kept.length + keep.length;
    const left = openAll.length - keep.length - rej.length;
    await ui.api("merged", { scope: label, cid: into, tids: ts.filter((t) => !backIds.some((id) => S.findings[id]?.tid === t.id)).map((t) => t.id), summary: tx(`${keptN} kept, ${notKept.length + rej.length} not kept${left ? `, ${left} still open` : ""}.`, `保留 ${keptN} 项，未保留 ${notKept.length + rej.length} 项${left ? `，${left} 项待定` : ""}。`) });
    setBusy(false);
    ui.setModal(null);
    ui.go(into);
    ui.toast(tx(`Merged into ${intoLabel} · ${keptN} decision${keptN === 1 ? "" : "s"} kept`, `已合并到 ${intoLabel} · 保留 ${keptN} 项决策`));
    ui.burst(window.innerWidth / 2, window.innerHeight / 2 - 140, 18);
  }
  function rerun() {
    setChoice({});
    setBack({});
    ui.toast(tx(`Report re-run · ${kept.length} kept, ${open.length} not decided, ${inConflict.length} in conflict`, `报告已重新生成 · 保留 ${kept.length}，未决定 ${open.length}，冲突 ${inConflict.length}`), "info");
  }
  async function sendBack() {
    setBusy(true);
    const r = await ui.api("sendBack", { fids: backIds, note: note || "needs more work" });
    setBusy(false);
    if (r.ok) { ui.setModal(null); ui.toast(tx(`Sent ${backIds.length} back. The agent is on it.`, `已退回 ${backIds.length} 项，智能体正在处理。`), "info"); }
  }

  return (
    <Overlay>
      <h2>{isThread ? tx(`Merge ${label}`, `合并 ${label}`) : tx(`Wrap up ${label}`, `收尾 ${label}`)}</h2>
      <div className="mut">{isZhUI() ? `${isThread ? "这个子频道的成果。" : `${ts.length} 个子频道的成果。`}大部分事情在过程中已经定了；剩下的会再问一次，你也可以先跳过。` : <>{isThread ? "What this sub-thread produced." : `What ${ts.length} sub-thread${ts.length === 1 ? "" : "s"} produced.`} Most things were decided along the way; anything left is asked once more. You can still skip it.</>}</div>
      <h5 className="lbl">{tx("Kept", "保留")} · {kept.length}</h5>
      {kept.length ? kept.map((f) => (
        <div key={f.id} className="mrow"><span className="okc">✓</span><div style={{ flex: 1 }}>{f.text}{f.amount ? ` · ${money(f.amount, ch.caps.currency)}` : ""}<div className="s">{src(f)} · {tx(`approved by ${nameOf(S, f.decidedBy)}`, `${nameOf(S, f.decidedBy)} 批准`)}</div></div>{tick(f)}</div>
      )) : <div className="mrow mut">{tx("Nothing yet", "暂无")}</div>}
      <h5 className="lbl">{tx("Not decided", "未决定")} · {open.length}</h5>
      {!open.length && <div className="mrow mut">{tx("None", "无")}</div>}
      {open.map((i) => {
        if (i.kind === "finding" && isMine(i, me)) {
          const f = i.finding;
          const c = ch1(f);
          return (
            <div key={i.id} className="mrow">
              <span className="accc">•</span>
              <div style={{ flex: 1 }}>{f.text}{f.amount ? ` · ${money(f.amount, ch.caps.currency)}` : ""}<div className="s">{src(f)}{f.suggest ? tx(` · AI suggests ${f.suggest.verdict}`, ` · AI 建议${f.suggest.verdict === "keep" ? "保留" : "否决"}`) : ""}</div></div>
              <div className="seg" role="radiogroup" aria-label="Decision">
                <button className={c === "keep" ? "on k" : ""} onClick={() => setChoice({ ...choice, [f.id]: "keep" })}>{tx("Keep", "保留")}</button>
                <button className={c === "reject" ? "on x" : ""} onClick={() => setChoice({ ...choice, [f.id]: "reject" })}>{tx("Reject", "否决")}</button>
                <button className={c === "later" ? "on" : ""} onClick={() => setChoice({ ...choice, [f.id]: "later" })}>{tx("Later", "稍后")}</button>
              </div>
              {tick(f)}
            </div>
          );
        }
        return (
          <div key={i.id} className="mrow">
            <KindChip item={i} />
            <div style={{ flex: 1 }}>{titleOf(S, i)}<div className="s">{where(S, i.cid)}{isMine(i, me) ? "" : tx(` · ${nameOf(S, i.deciderId)} decides`, ` · 由 ${nameOf(S, i.deciderId)} 决定`)}</div></div>
            <button className="lnk" onClick={() => { ui.setModal(null); ui.go("home"); ui.setPick(i.id); }}>{isMine(i, me) ? tx("Decide now", "现在决定") : tx("View", "查看")}</button>
          </div>
        );
      })}
      <h5 className="lbl">{tx("Rejected", "已否决")} · {notKept.length}</h5>
      {notKept.length ? notKept.map((f) => (
        <div key={f.id} className="mrow"><span className="badc">✕</span><div style={{ flex: 1, color: "var(--mut)" }}>{f.text}<div className="s">{f.reason || tx("rejected", "已否决")} · {src(f)}</div></div></div>
      )) : <div className="mrow mut">{tx("None", "无")}</div>}
      <h5 className="lbl">{tx("In conflict", "冲突中")} · {inConflict.length}</h5>
      {inConflict.length ? inConflict.map((i) => (
        <div key={i.id} className="mrow">
          <KindChip item={i} />
          <div style={{ flex: 1 }}>{titleOf(S, i)}<div className="s">{where(S, i.cid)}{isMine(i, me) ? "" : tx(` · ${nameOf(S, i.deciderId)} decides`, ` · 由 ${nameOf(S, i.deciderId)} 决定`)}</div></div>
          <button className="lnk" onClick={() => { ui.setModal(null); ui.go("home"); ui.setPick(i.id); }}>{isMine(i, me) ? tx("Decide now", "现在决定") : tx("View", "查看")}</button>
        </div>
      )) : <div className="mrow mut">{tx("None", "无")}</div>}
      {backIds.length > 0 && (
        <div className="rowf" style={{ marginTop: 14 }}>
          <input className="inp" placeholder={tx("What should the agent change?", "智能体应该改什么？")} value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn ghost" disabled={busy} onClick={sendBack}>{tx(`Send ${backIds.length} back`, `退回 ${backIds.length} 项`)}</button>
        </div>
      )}
      <div className="mf">
        <button className="lnk" onClick={() => ui.setModal(null)}>{tx("Skip for now", "先跳过")}</button>
        <button className="lnk" onClick={rerun}>{tx("Re-run", "重新生成")}</button>
        <button className="lnk" onClick={() => ui.setModal({ type: "export" })}>{tx("Export only", "仅导出")}</button>
        <button className="btn lg" disabled={busy} onClick={merge}>{tx(`Merge into ${intoLabel}`, `合并到 ${intoLabel}`)}</button>
      </div>
    </Overlay>
  );
}

// ------------------------------------------------------------------ export
export function exportMarkdown(S: PublicState) {
  const ch = S.conts[S.channelOrder[0]] as Channel;
  const dec = Object.values(S.findings).filter((f) => f.status === "approved").sort((a, b) => (a.decidedAt || 0) - (b.decidedAt || 0));
  const zh = isZhUI();
  const lines = zh ? [
    `# ${S.name} · 已批准的决策`,
    "",
    ch.goal ? `目标：${ch.goal}` : "",
    ch.caps.budget ? `预算：已用 ${money(approvedBudget(S, ch.id), ch.caps.currency)}，上限 ${money(ch.caps.budget, ch.caps.currency)}` : "",
    "",
    ...dec.map((f) => `- **${f.text}**${f.amount ? `（${money(f.amount, ch.caps.currency)}）` : ""}。${where(S, f.tid)}，${nameOf(S, f.author)}，${nameOf(S, f.decidedBy)} 批准${f.decidedAt ? " " + hhmm(f.decidedAt) : ""}${f.shipped ? `，已在 ${f.shipped} 上线` : ""}`),
    dec.length ? "" : "_还没有获批的内容。_",
    "",
    "_导出自 Synapsis，只包含已批准的决策。_",
  ] : [
    `# ${S.name} · approved decisions`,
    "",
    ch.goal ? `Goal: ${ch.goal}` : "",
    ch.caps.budget ? `Budget: ${money(approvedBudget(S, ch.id), ch.caps.currency)} of ${money(ch.caps.budget, ch.caps.currency)}` : "",
    "",
    ...dec.map((f) => `- **${f.text}**${f.amount ? ` (${money(f.amount, ch.caps.currency)})` : ""}. ${where(S, f.tid)}, ${nameOf(S, f.author)}, approved by ${nameOf(S, f.decidedBy)}${f.decidedAt ? " " + hhmm(f.decidedAt) : ""}${f.shipped ? `, shipped in ${f.shipped}` : ""}`),
    dec.length ? "" : "_Nothing approved yet._",
    "",
    "_Exported from Synapsis. Only approved decisions are included._",
  ];
  return lines.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
}

export function ExportModal() {
  const ui = useUI();
  const md = useMemo(() => exportMarkdown(ui.S), [ui.S]);
  return (
    <Overlay>
      <h2>{tx("Export decisions", "导出决策")}</h2>
      <div className="mut">{tx("Paste into Discord, Google Docs or GitHub. Every line keeps its source and who approved it.", "可粘贴到微信、飞书文档或 GitHub。每一行都保留来源和批准人。")}</div>
      <pre className="md">{md}</pre>
      <div className="mf">
        <button className="lnk" onClick={() => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([md], { type: "text/markdown" })); a.download = `${ui.S.slug}-decisions.md`; a.click(); }}>{tx("Download .md", "下载 .md")}</button>
        <button className="lnk" onClick={() => ui.setModal(null)}>{tx("Close", "关闭")}</button>
        <button className="btn lg" onClick={() => { navigator.clipboard?.writeText(md); ui.toast(tx("Copied to clipboard", "已复制到剪贴板")); }}>{tx("Copy Markdown", "复制 Markdown")}</button>
      </div>
    </Overlay>
  );
}

// ------------------------------------------------------------------ settings
/** Models some keys can use that aicodewith.ai's public list leaves out. */
const EXTRA_MODELS = ["deepseek-v4-flash"];

export function SettingsModal() {
  const ui = useUI();
  const { S, me } = ui;
  const [key, setKey] = useState("");
  const [models, setModels] = useState<string[]>(EXTRA_MODELS);
  const myModel = S.models?.[me] || S.mode.defaultModel;
  useEffect(() => {
    ui.api("listModels").then((r) => { if (Array.isArray(r.models) && r.models.length) setModels([...new Set([...EXTRA_MODELS, ...(r.models as string[])])].sort()); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [ag, setAg] = useState({ name: "", task: "", model: "", instructions: "", replyMode: "mention" });
  const link = typeof window !== "undefined" ? `${window.location.origin}/s/${S.slug}` : "";
  return (
    <Overlay>
      <h2>Settings</h2>
      <div className="mut">{S.name} · {S.mode.storage === "supabase" ? "saved in Supabase" : "local mode (resets when the server restarts)"} · agents {S.mode.ai === "live" ? "live" : "scripted"}</div>

      <div className="card2">
        <h4>Font</h4>
        <div className="mut" style={{ fontSize: 13 }}>How Synapsis reads on this device. Code and numbers stay in mono.</div>
        <FontPicker />
      </div>

      <div className="card2">
        <h4>Invite your team</h4>
        <div className="mut" style={{ fontSize: 13 }}>Anyone with the link picks a name and joins. Sign in with email to keep your seat on any device.</div>
        <div className="rowf" style={{ marginTop: 10 }}>
          <input className="inp" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Invite link" />
          <button className="btn ghost" onClick={() => { navigator.clipboard?.writeText(link); ui.toast("Invite link copied.", "info"); }}>Copy</button>
        </div>
      </div>

      <div className="card2">
        <h4>Your AI key</h4>
        <div className="mut" style={{ fontSize: 13 }}>Paste an aicodewith.ai key. Agents you own run on it, and so does every agent whose owner hasn&apos;t added one. It stays on the server and other members never see it. {S.keys[me] ? <b className="okc">You have a key saved.</b> : S.mode.serverKey ? "Without one, your agents use this server's key." : "Without one, agents use scripted replies."}</div>
        <div className="rowf" style={{ marginTop: 10 }}>
          <input className="inp" type="password" placeholder="sk-…" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" aria-label="aicodewith.ai key" />
          <button className="btn ghost" disabled={!key && !S.keys[me]} onClick={async () => { const saving = !!key; const r = await ui.api("saveKey", { key }); if (r.ok) { setKey(""); ui.toast(saving ? "Key saved. Your agents run on it now." : "Key removed.", "info"); } }}>{key ? "Save key" : "Remove key"}</button>
        </div>
        {S.keys[me] && (
          <label className="fld">Model <span className="h">your agents run on this</span>
            <select className="inp" value={myModel} onChange={async (e) => { const r = await ui.api("setModel", { model: e.target.value }); if (r.ok) ui.toast(`Agents now run on ${e.target.value}.`, "info"); }}>
              {!models.includes(myModel) && <option value={myModel}>{myModel}</option>}
              {models.map((id) => <option key={id} value={id}>{id}</option>)}
            </select>
          </label>
        )}
      </div>

      <div className="card2">
        <h4>Add your agent</h4>
        <div className="mut" style={{ fontSize: 13 }}>It starts from the team&apos;s approved decisions only, and runs on your key.</div>
        <label className="fld">Name<input className="inp" value={ag.name} onChange={(e) => setAg({ ...ag, name: e.target.value })} placeholder="Pitch" /></label>
        <label className="fld">What it works on<input className="inp" value={ag.task} onChange={(e) => setAg({ ...ag, task: e.target.value })} placeholder="writing the 5-minute pitch" /></label>
        <label className="fld">Model <span className="h">aicodewith.ai model id, optional</span><input className="inp" value={ag.model} onChange={(e) => setAg({ ...ag, model: e.target.value })} placeholder={S.mode.defaultModel} /></label>
        <label className="fld">Instructions<textarea className="inp" value={ag.instructions} onChange={(e) => setAg({ ...ag, instructions: e.target.value })} placeholder="Be concise. Tie ideas to the budget." /></label>
        <label className="fld">Replies<select className="inp" value={ag.replyMode} onChange={(e) => setAg({ ...ag, replyMode: e.target.value })}><option value="mention">Only when @mentioned</option><option value="relevant">Joins in when relevant</option></select></label>
        <div style={{ marginTop: 14 }}>
          <button className="btn" disabled={!ag.name.trim()} onClick={async () => {
            const r = await ui.api("createAgent", ag);
            if (r.ok) { ui.toast(`@${r.handle} joined. It starts from approved decisions only.`); setAg({ name: "", task: "", model: "", instructions: "", replyMode: "mention" }); }
          }}>Add agent</button>
        </div>
      </div>

      <div className="card2">
        <h4>Team rules</h4>
        <dl className="kv">
          <dt>Approving</dt><dd>People approve; AI suggests keep or reject</dd>
          <dt>Conflicts</dt><dd>{S.settings.conflictDecider === "owner" ? "The channel owner decides" : "Group vote"}</dd>
          <dt>Agent replies</dt><dd>At most 3 agent replies per human action</dd>
          <dt>Model calls</dt><dd>{S.usage.calls} of {S.mode.cap} used</dd>
        </dl>
      </div>

      {S.template !== "blank" && (
        <div className="card2">
          <h4>Demo server</h4>
          <div className="mut" style={{ fontSize: 13 }}>Clears messages, sub-threads and decisions. People and keys stay.</div>
          <div style={{ marginTop: 10 }}><button className="btn ghost" onClick={async () => { if (confirm("Reset this demo server? Messages, sub-threads and decisions are cleared.")) { const r = await ui.api("reset"); if (r.ok) { ui.setModal(null); ui.go("home"); ui.toast("Demo reset.", "info"); } } }}>Reset demo</button></div>
        </div>
      )}
      <div className="mf"><button className="lnk" onClick={() => ui.setModal(null)}>Close</button></div>
    </Overlay>
  );
}

// ------------------------------------------------------------------ hand over
export function HandoverModal({ tid }: { tid: string }) {
  const ui = useUI();
  const { S } = ui;
  const t = S.conts[tid] as Thread;
  const [to, setTo] = useState("");
  if (!t) return null;
  return (
    <Overlay narrow>
      <h2>Hand over ↳ {t.name}</h2>
      <div className="mut">The new owner gets the full context: {t.messages.filter((m) => m.atype !== "system").length} messages and {t.findings.length} findings. They decide what the agent proposes from now on.</div>
      <label className="fld">New owner
        <select className="inp" value={to} onChange={(e) => setTo(e.target.value)}>
          <option value="">Choose a person or agent…</option>
          {Object.values(S.people).filter((p) => p.id !== t.ownerId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          {Object.values(S.agents).filter((a) => a.id !== t.ownerId).map((a) => <option key={a.id} value={a.id}>{a.name} (agent)</option>)}
        </select>
      </label>
      <div className="mf">
        <button className="lnk" onClick={() => ui.setModal(null)}>Cancel</button>
        <button className="btn lg" disabled={!to} onClick={async () => { const r = await ui.api("handover", { tid, to }); if (r.ok) { ui.setModal(null); ui.toast(`↳ ${t.name} now belongs to ${nameOf(S, to)}.`, "info"); } }}>Hand over</button>
      </div>
    </Overlay>
  );
}

// ------------------------------------------------------------------ agent profile
export function PersonModal({ pid }: { pid: string }) {
  const ui = useUI();
  const { S } = ui;
  const [now] = useState(() => Date.now());
  const p = S.people[pid];
  if (!p) return null;
  const online = pid === ui.me || now - p.lastSeen < ONLINE_MS;
  const owns = Object.values(S.conts).filter((c) => c.ownerId === pid);
  const agents = Object.values(S.agents).filter((a) => a.ownerId === pid);
  const decided = Object.values(S.findings).filter((f) => f.decidedBy === pid && f.status === "approved").slice(-5).reverse();
  const go = (cid: string) => { ui.setModal(null); ui.go(cid); };
  return (
    <Overlay narrow>
      <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
        <Avatar id={pid} size="lg" online={online} />
        <div><h2 style={{ margin: 0 }}>{p.name}{pid === ui.me && <span className="dim" style={{ fontWeight: 500, fontSize: 15 }}> (you)</span>}</h2><div className="mut" style={{ fontSize: 13 }}>@{p.handle} · {online ? "Online" : "Offline · gets a catch-up on return"}</div></div>
      </div>
      <dl className="kv">
        <dt>Role</dt><dd>{p.role ? p.role[0].toUpperCase() + p.role.slice(1) : "Not set"}</dd>
        <dt>Owns</dt><dd>{owns.length ? owns.map((c, i) => <span key={c.id}>{i > 0 && ", "}<button className="lnk" onClick={() => go(c.id)}>{where(S, c.id)}</button></span>) : "Nothing yet"}</dd>
        <dt>Their agents</dt><dd>{agents.length ? agents.map((a) => a.name).join(", ") : "None"}</dd>
        <dt>AI key</dt><dd>{S.keys[pid] ? "Own aicodewith.ai key" : "Uses the server's"}</dd>
        <dt>Joined</dt><dd>{hhmm(p.joinedAt)}</dd>
        <dt>Approved</dt><dd>{decided.length ? <ul style={{ margin: 0, paddingLeft: 16 }}>{decided.map((f) => <li key={f.id}>{f.text}</li>)}</ul> : "No decisions yet"}</dd>
      </dl>
      <div className="mf"><button className="btn ghost" onClick={() => ui.setModal(null)}>Close</button></div>
    </Overlay>
  );
}

export function AgentModal({ aid }: { aid: string }) {
  const ui = useUI();
  const { S } = ui;
  const a = S.agents[aid];
  if (!a) return null;
  const on = a.replyMode === "relevant";
  const u = S.usage.byAgent?.[aid];
  return (
    <Overlay narrow>
      <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
        <Avatar id={aid} size="lg" />
        <div><h2 style={{ margin: 0 }}>{a.name}</h2><div className="mut" style={{ fontSize: 13 }}>{a.builtin ? "Built in · works across the server" : a.threadId ? `Works in ${where(S, a.threadId)}` : "Server-level agent"}</div></div>
      </div>
      <dl className="kv">
        <dt>Works on</dt><dd>{a.task}</dd>
        <dt>Status</dt><dd>{a.status === "paused" ? <span className="badc">paused · waiting for a choice</span> : a.status}</dd>
        <dt>Key</dt><dd>{a.ownerId ? `${nameOf(S, a.ownerId)}'s ${S.keys[a.ownerId] ? "aicodewith.ai key" : "agent · server key"}` : "Server key"}</dd>
        <dt>Model</dt><dd className="mono" style={{ fontSize: 12 }}>{modelFor(S, a)}</dd>
        {a.instructions && <><dt>Instructions</dt><dd>{a.instructions}</dd></>}
        <dt>Memory</dt><dd>Every approved decision. Other sub-threads&apos; drafts, marked unapproved.</dd>
        <dt>Usage</dt><dd>{u ? `${u.tokens.toLocaleString("en-US")} tokens · ${u.calls} calls` : "No model calls yet"}</dd>
      </dl>
      <div className="card2" style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ flex: 1 }}><b style={{ fontSize: 13 }}>{on ? "Joins in" : "On @mention"}</b><div className="mut" style={{ fontSize: 12 }}>{on ? "Answers in its sub-thread and in the chats above it, no @ needed." : "Answers in its own sub-thread; anywhere else only when @mentioned."}</div></div>
        <button className={`sw ${on ? "on" : ""}`} aria-label="Toggle replies" onClick={() => ui.api("setReply", { aid, mode: on ? "mention" : "relevant" })} />
      </div>
      <div className="mf"><button className="btn ghost" onClick={() => ui.setModal(null)}>Close</button></div>
    </Overlay>
  );
}
