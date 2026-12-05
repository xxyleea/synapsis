"use client";
import { BecauseLine } from "./Ripple";
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import type { Channel, Finding, Thread } from "@/lib/types";
import { approvedBudget, isMine, kindLabel, kmoney, money, nameOf, titleOf, where, type Item } from "@/lib/decisions";
import { Avatar, useUI } from "./ui";
import { isZhUI, kindTx, roleTx, tx } from "@/lib/i18n";
import { CodeCard } from "./CodeCard";

export interface CardActs { confirm: () => void; later: () => void; toggle: (d: number) => void; canChoose: boolean; mine: boolean; isLater: boolean }

const tname = (S: ReturnType<typeof useUI>["S"], f: Finding) => (S.conts[f.tid] as Thread)?.name || "?";

/** Options a conflict can be resolved with (rejected / replaced findings drop out). */
export function conflictOptions(item: Extract<Item, { kind: "conflict" }>) {
  return item.findings.filter((f) => f.status !== "rejected" && f.status !== "superseded");
}

export function KindChip({ item }: { item: Item }) {
  const k = kindLabel(item);
  return <span className={`chip ${k.cls}`}>{k.text}</span>;
}

export function DecisionCard({ item, size, primary, actRef, before }: {
  item: Item;
  size: "big" | "inline";
  primary?: boolean;
  actRef?: MutableRefObject<CardActs | null>;
  before?: () => Promise<void>;
}) {
  const ui = useUI();
  const { S, me } = ui;
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const edRef = useRef<HTMLTextAreaElement>(null);
  const mine = isMine(item, me);
  const big = size === "big";

  const opts: unknown[] = item.kind === "conflict" ? (item.conflict.kind === "time" ? item.conflict.choices || [] : conflictOptions(item)) : item.kind === "clash" ? item.card.opts : item.kind === "finding" ? item.finding.options || [] : [];
  const sel = Math.min(ui.sel[item.id] ?? 0, Math.max(0, opts.length - 1));

  async function run(fn: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    try {
      if (before) await before();
      await fn();
    } finally {
      setBusy(false);
    }
  }
  const pick = (i: number) => run(async () => {
    const o = item.kind === "finding" ? item.finding.options?.[i] : null;
    if (o) await ui.decide("choose", { fid: item.id, i }, { cid: item.cid, win: true, msg: tx(`Going with “${o}”. Saved to team memory.`, `就按“${o}”来。已存入团队记忆。`) });
  });
  const confirm = () => item.kind === "finding" && item.finding.options?.length ? pick(sel) : run(async () => {
    if (item.kind === "finding") {
      const v = edRef.current?.value.trim();
      if (editing && v && v !== item.finding.text) await ui.api("edit", { fid: item.id, text: v });
      setEditing(false);
      await ui.decide("approve", { fid: item.id }, { cid: item.cid, win: true });
    } else if (item.kind === "pr") {
      const other = item.card.approvals[item.part === "copy" ? "code" : "copy"];
      await ui.decide("approvePR", { msg: item.msg.id, part: item.part }, { cid: item.cid, win: !!other, msg: other ? tx(`PR #${item.card.pr} shipped. It's in team memory.`, `PR #${item.card.pr} 已上线，已存入团队记忆。`) : tx(`${item.part === "copy" ? "Copy and look" : "Code"} approved. The other half is next.`, `${item.part === "copy" ? "文案和外观" : "代码"}已批准，接下来是另一半。`) });
    } else if (item.kind === "conflict") {
      const keep = opts[sel] as { id: string; label?: string } | undefined;
      if (keep) await ui.decide("resolve", { conflict: item.id, keep: keep.id }, { cid: item.cid, win: true, msg: keep.label ? tx(`${keep.label}. Saved to team memory.`, `${keep.label}。已存入团队记忆。`) : undefined });
    } else {
      await ui.decide("resolveInstr", { msg: item.id, i: sel }, { cid: item.cid, win: true, msg: tx(`Going with “${item.card.opts[sel]?.value}”. ${nameOf(S, item.card.agent)} resumed.`, `就按“${item.card.opts[sel]?.value}”来。${nameOf(S, item.card.agent)} 已恢复工作。`) });
    }
  });
  const later = () => run(async () => {
    if (item.later || item.kind === "pr") return;
    if (item.kind === "finding") await ui.decide("skip", { fid: item.id }, { cid: item.cid, msg: tx("Saved for later. The merge report asks once more.", "已留待稍后。合并报告时会再问一次。") });
    else if (item.kind === "conflict") await ui.decide("resolve", { conflict: item.id, keep: "both" }, { cid: item.cid, msg: tx("Kept both for now. It comes back in the merge report.", "暂时两个都保留。合并报告时会再出现。") });
    else await ui.decide("laterInstr", { msg: item.id }, { cid: item.cid, msg: tx("Saved for later. The agent stays paused until someone chooses.", "已留待稍后。有人选定之前，智能体保持暂停。") });
  });
  const reject = () => run(async () => { await ui.decide("reject", { fid: item.id }, { cid: item.cid, msg: tx("Rejected. Agents won't build on it.", "已否决。智能体不会再基于它工作。") }); });

  useEffect(() => {
    if (!actRef) return;
    actRef.current = {
      confirm, later,
      toggle: (d: number) => opts.length > 1 && ui.setSel(item.id, (sel + d + opts.length) % opts.length),
      canChoose: opts.length > 1, mine, isLater: item.later,
    };
  });
  useEffect(() => { if (editing) edRef.current?.focus(); }, [editing]);

  const decider = item.deciderId;
  const ownWhat = (() => {
    const c = S.conts[item.cid];
    if (!c) return "";
    if (c.type === "thread" && decider === c.ownerId) return where(S, c.id);
    const ch = item.kind === "conflict" ? (S.conts[item.conflict.channelId] as Channel) : c.type === "thread" ? (S.conts[c.channelId] as Channel) : (c as Channel);
    return `#${ch.name}`;
  })();
  const waitNote = (
    <div className="wait">
      {decider && <Avatar id={decider} size="sm" />}
      {isZhUI() ? <span>等待 <b style={{ color: "var(--tx)" }}>{nameOf(S, decider)}</b> 决定。{ownWhat} 由 TA 负责，所以由 TA 来定。</span> : <span>Waiting on <b style={{ color: "var(--tx)" }}>{nameOf(S, decider)}</b>. They decide this because they own {ownWhat}.</span>}
    </div>
  );
  const btnCls = big ? "btn lg" : `btn sm ${primary ? "" : "ghost"}`;
  const keys = (choose: boolean) => big && mine ? (
    <div className="keys"><span><span className="kbd">↵</span> {tx("confirm", "确认")}</span>{choose && <span><span className="kbd">←</span><span className="kbd">→</span> {tx("choose", "选择")}</span>}{!item.later && <span><span className="kbd">L</span> {tx("later", "稍后")}</span>}</div>
  ) : null;

  // ---------------------------------------------------------------- Code Agent change (two approvals)
  if (item.kind === "pr") {
    const card = <CodeCard m={item.msg} card={item.card} big={big} primary={primary} focus={item.part} />;
    if (!big) return card;
    return (
      <>
        <h2>{item.part === "copy" ? tx("Check the copy and look", "检查文案和外观") : tx("Review the code", "审查代码")} · {item.card.title}</h2>
        <div className="sub2">{isZhUI() ? `${nameOf(S, item.msg.author)} 实现了一项已批准的决策。${item.part === "copy" ? "你检查学生会看到的内容；代码另行审查。" : "你审查代码；文案和外观另行检查。"}` : <>{nameOf(S, item.msg.author)} built an approved decision. {item.part === "copy" ? "You check what students will see; the code is reviewed separately." : "You review the code; the copy and look are checked separately."}</>}</div>
        <p style={{ margin: "0 0 12px", color: "var(--mut)" }}>{item.card.summary}</p>
        {card}
        {mine ? keys(false) : waitNote}
      </>
    );
  }

  // ---------------------------------------------------------------- finding
  if (item.kind === "finding") {
    const f = item.finding;
    const cur = (S.conts[f.channelId] as Channel)?.caps.currency;
    const text = editing
      ? <textarea ref={edRef} className="ed" defaultValue={f.text} style={big ? { flex: 1 } : undefined} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); confirm(); } if (e.key === "Escape") setEditing(false); }} />
      : big ? <div style={{ fontWeight: 600, fontSize: 16, flex: 1 }}>{f.text}</div> : <div className="t">{f.text}</div>;
    const suggest = f.suggest && <div className={big ? "sg" : "s"} style={big ? undefined : { marginTop: 6 }}>{tx("AI suggests", "AI 建议")} <b className={f.suggest.verdict} style={big ? undefined : { color: f.suggest.verdict === "keep" ? "var(--ok)" : "var(--bad)" }}>{isZhUI() ? (f.suggest.verdict === "keep" ? "保留" : "否决") : f.suggest.verdict}</b>{tx(": ", "：")}{f.suggest.why}</div>;
    const sentBack = f.reason?.startsWith("sent back") && <div className={big ? "sg" : "s"}>{f.reason}</div>;
    const choice = !!f.options?.length;
    const acts = mine && choice ? (
      <div className={big ? "fa" : "acts"} style={{ flexWrap: "wrap" }}>
        {f.options!.map((o, i) => <button key={i} className={big ? `btn lg ${i === sel ? "" : "ghost"}` : `btn sm ${i === sel && primary ? "" : "ghost"}`} disabled={busy} onClick={() => pick(i)}>{o}</button>)}
        <button className="lnk" disabled={busy} onClick={reject}>{tx("Reject all", "全部否决")}</button>
        {!item.later && <button className="lnk" disabled={busy} onClick={later}>{tx("Later", "稍后")}</button>}
        {keys(true)}
      </div>
    ) : mine ? (
      <div className={big ? "fa" : "acts"}>
        <button className={btnCls} disabled={busy} onClick={confirm}>{editing ? tx("Save & approve", "保存并批准") : tx("Approve", "批准")}</button>
        {!editing && <button className="lnk" onClick={() => setEditing(true)}>{tx("Edit", "编辑")}</button>}
        {editing && <button className="lnk" onClick={() => setEditing(false)}>{tx("Cancel edit", "取消编辑")}</button>}
        <button className="lnk" disabled={busy} onClick={reject}>{tx("Reject", "否决")}</button>
        {!item.later && <button className="lnk" disabled={busy} onClick={later}>{tx("Later", "稍后")}</button>}
        {keys(false)}
      </div>
    ) : waitNote;
    if (big) return (
      <>
        <h2>{nameOf(S, f.author)} {choice ? tx("needs a choice", "需要你做个选择") : tx("proposes", "提议")}</h2>
        <div className="sub2">{choice ? tx("Pick one. Every agent builds on it from now on.", "选一个。从现在起，每个智能体都会以它为准。") : tx("Approve it and every agent builds on it from now on.", "批准后，每个智能体都会以它为准。")}</div>
        <div className="big1"><Avatar id={f.author} size="lg" />{text}{f.amount ? <span className="a">{money(f.amount, cur)}</span> : <span className="a dim" style={{ fontSize: 13 }}>{tx("no cost", "无费用")}</span>}</div>
        <BecauseLine f={f} big />{suggest}{sentBack}{acts}
      </>
    );
    return (
      <div className={`ic ${primary && mine ? "need" : ""}`}>
        <div className="row"><div style={{ flex: 1, minWidth: 0 }}>{text}<div className="s">{choice ? tx("Choose one", "选一个") : kindTx(f.kind)} · {nameOf(S, f.author)}{item.later ? tx(" · saved for later", " · 留待稍后") : ""}{f.edited ? tx(" · edited", " · 已编辑") : ""}</div></div>{f.amount ? <span className="a">{money(f.amount, cur)}</span> : null}</div>
        <BecauseLine f={f} />{suggest}{sentBack}{acts}
      </div>
    );
  }

  // ---------------------------------------------------------------- budget / AI conflict
  if (item.kind === "conflict") {
    const c = item.conflict;
    const ch = S.conts[c.channelId] as Channel;
    const cur = ch?.caps.currency || "HK$";
    const cap = ch?.caps.budget || c.cap || 0;
    const fs = opts as Finding[];
    const isBudget = c.kind === "budget";
    if (c.kind === "time") {
      const ch2 = (c.choices || []);
      const pair = (
        <div className="vs">
          {item.findings.map((f, i) => (
            <span key={f.id} style={{ display: "contents" }}>
              {i > 0 && <span className="x">VS</span>}
              <div className="opt"><div className="w">{big && <Avatar id={f.author} size="sm" />}↳ {tname(S, f)} · {nameOf(S, f.author)}</div><div className="t">{f.text}</div><div className="w">{tx("owner", "负责人")} {nameOf(S, (S.conts[f.tid] as Thread)?.ownerId)}{S.people[(S.conts[f.tid] as Thread)?.ownerId]?.role ? ` · ${roleTx(S.people[(S.conts[f.tid] as Thread)?.ownerId]!.role!)}` : ""}</div></div>
            </span>
          ))}
        </div>
      );
      const choiceTiles = ch2.map((o, i) => (
        <button key={o.id} className={`tile ${sel === i ? "sel" : ""}`} onClick={() => ui.setSel(item.id, i)}><span className="r" /><div className="t" style={big ? { fontSize: 15 } : undefined}>{o.label}</div></button>
      ));
      const acts = mine ? (
        <div className={big ? "fa" : "acts"}>
          <button className={btnCls} disabled={busy} onClick={confirm}>{ch2[sel]?.label || tx("Choose", "选择")}</button>
          {c.state === "open" && <button className="lnk" disabled={busy} onClick={later}>{tx("Keep both for now", "暂时都保留")}</button>}
          {keys(true)}
        </div>
      ) : waitNote;
      const sub = tx(`The plan and the codebase disagree on time. ${mine ? `You decide because you own #${ch?.name}.` : ""}`, `计划和代码库在时间上对不上。${mine ? `#${ch?.name} 由你负责，所以由你来定。` : ""}`);
      if (big) return (<><h2>{c.note}</h2><div className="sub2">{sub}</div>{pair}<div className="tiles">{choiceTiles}</div>{acts}</>);
      return (
        <div className={`ic conf ${primary && mine ? "need" : ""}`}>
          <div className="head"><KindChip item={item} />{c.note}{tx(".", "。")}{item.later && <span className="chip">{tx("kept both for now", "暂时都保留")}</span>}</div>
          {pair}<div className="mini">{choiceTiles}</div>{acts}
        </div>
      );
    }
    const chosen = fs[sel];
    const room = (f: Finding) => cap - approvedBudget(S, c.channelId, [f.id]) - (f.amount || 0);
    const others = (f: Finding) => fs.filter((o) => o.id !== f.id && o.status !== "approved");
    const label = chosen ? tx(`Keep ${tname(S, chosen)}`, `保留${tname(S, chosen)}`) : tx("Keep", "保留");
    const bar = isBudget && chosen && cap ? (() => {
      const base = approvedBudget(S, c.channelId, [chosen.id]);
      const a = chosen.amount || 0;
      const rest = cap - base - a;
      const tot = Math.max(cap, base + a);
      const ot = others(chosen);
      return (
        <>
          <div className={`bar ${big ? "" : "thin"}`}><i className="g" style={{ width: `${(base / tot) * 100}%` }} /><i className={rest < 0 ? "x" : "p"} style={{ width: `${(a / tot) * 100}%` }} /><i className="q" style={{ width: `${(Math.max(0, rest) / tot) * 100}%` }} /></div>
          <div className="bl"><span>{isZhUI() ? `${base ? `已批准 ${kmoney(base, cur)} + ` : ""}${tname(S, chosen)} ${kmoney(a, cur)}${ot.length ? ` + ${[...new Set(ot.map((o) => tname(S, o)))].join("、")}重新规划 ${kmoney(Math.max(0, rest), cur)}` : ""}` : <>{base ? `${kmoney(base, cur)} approved + ` : ""}{kmoney(a, cur)} {tname(S, chosen)}{ot.length ? ` + ${kmoney(Math.max(0, rest), cur)} for ${[...new Set(ot.map((o) => tname(S, o)))].join(" & ")}'s re-plan` : ""}</>}</span><span>{rest < 0 ? <span className="badc">{tx(`over by ${kmoney(-rest, cur)}`, `超出 ${kmoney(-rest, cur)}`)}</span> : tx(`fits ${kmoney(cap, cur)}`, `在 ${kmoney(cap, cur)} 以内`)}</span></div>
        </>
      );
    })() : null;
    const tiles = fs.map((f, i) => (
      <button key={f.id} className={`tile ${sel === i ? "sel" : ""}`} onClick={() => ui.setSel(item.id, i)}>
        <span className="r" />
        <div className="w">{big && <Avatar id={f.author} size="sm" />}↳ {tname(S, f)} · {big ? tx("owner ", "负责人 ") : ""}{nameOf(S, (S.conts[f.tid] as Thread)?.ownerId)}{f.status === "approved" ? tx(" · approved", " · 已批准") : ""}</div>
        <div className="t">{f.text}</div>
        {f.amount != null && <div className="a">{money(f.amount, cur)}</div>}
        {big && isBudget && others(f).length > 0 && <div className="o">{tx(`${[...new Set(others(f).map((o) => nameOf(S, o.author)))].join(" & ")} re-plan${new Set(others(f).map((o) => o.author)).size > 1 ? "" : "s"} to fit ${money(Math.max(0, room(f)), cur)}`, `${[...new Set(others(f).map((o) => nameOf(S, o.author)))].join("、")}重新规划，控制在 ${money(Math.max(0, room(f)), cur)} 以内`)}</div>}
      </button>
    ));
    const quote = big ? (() => {
      const tids = new Set(fs.map((f) => f.tid));
      const q = [...tids].flatMap((t) => S.conts[t]?.messages || []).filter((m) => m.atype === "person" && m.author !== me && !m.text.startsWith("/")).sort((a, b) => b.at - a.at)[0];
      return q ? <div className="quote"><Avatar id={q.author!} size="sm" /><span>{nameOf(S, q.author)}{tx(` in ${where(S, q.cid)}: `, `（${where(S, q.cid)}）：`)}“{q.text.replace(/@\w+\s*/g, "").slice(0, 140)}”</span></div> : null;
    })() : null;
    const sub = isZhUI() ? (isBudget ? `选出要保留的一方。另一个智能体会在剩余预算内重新规划。${mine ? `#${ch?.name} 由你负责，所以由你来定。` : ""}` : `${c.note ? c.note + "。" : ""}保留一个，另一个搁置。`) : isBudget
      ? `Pick what to keep. The other agent re-plans to fit what's left.${mine ? ` You decide because you own #${ch?.name}.` : ""}`
      : `${c.note ? c.note + ". " : ""}Keep one; the other is set aside.`;
    const acts = mine ? (
      <div className={big ? "fa" : "acts"}>
        <button className={btnCls} disabled={busy || !chosen} onClick={confirm}>{label}</button>
        {c.state === "open" && <button className="lnk" disabled={busy} onClick={later}>{tx("Keep both for now", "暂时都保留")}</button>}
        {keys(fs.length > 1)}
      </div>
    ) : waitNote;
    if (big) return (<><h2>{titleOf(S, item)}</h2><div className="sub2">{sub}</div><div className="tiles">{tiles}</div>{bar}{quote}{acts}</>);
    return (
      <div className={`ic conf ${primary && mine ? "need" : ""}`}>
        <div className="head"><KindChip item={item} />{isBudget ? tx(`${fs.map((f) => kmoney(f.amount || 0, cur)).join(" + ")} of ${kmoney(cap, cur)}. Pick one to keep.`, `${fs.map((f) => kmoney(f.amount || 0, cur)).join(" + ")}，预算 ${kmoney(cap, cur)}。选一个保留。`) : sub}{item.later && <span className="chip">{tx("kept both for now", "暂时都保留")}</span>}</div>
        <div className="mini">{tiles}</div>{bar}{acts}
      </div>
    );
  }

  // ---------------------------------------------------------------- instruction clash
  const card = item.card;
  const agentName = nameOf(S, card.agent);
  const tiles = card.opts.map((o, i) => (
    <button key={i} className={`tile ${sel === i ? "sel" : ""}`} onClick={() => ui.setSel(item.id, i)}>
      <span className="r" />
      <div className="w">{big && <Avatar id={o.by} size="sm" />}{tx(`asked by ${nameOf(S, o.by)}`, `${nameOf(S, o.by)} 提出`)}</div>
      <div className="t" style={big ? { fontSize: 16 } : undefined}>{o.value}</div>
    </button>
  ));
  const acts = mine ? (
    <div className={big ? "fa" : "acts"}>
      <button className={btnCls} disabled={busy} onClick={confirm}>{tx("Use", "采用")} “{card.opts[sel]?.value}”</button>
      {!item.later && <button className="lnk" disabled={busy} onClick={later}>{tx("Later", "稍后")}</button>}
      {keys(true)}
    </div>
  ) : waitNote;
  if (big) return (<><h2>{tx(`${agentName} got two different instructions`, `${agentName} 收到了两条不同的指令`)}</h2><div className="sub2">{tx(`About ${card.tag}. The agent paused until you choose.`, `关于 ${card.tag}。你选定之前，智能体先暂停。`)}</div><div className="tiles">{tiles}</div>{acts}</>);
  return (
    <div className={`ic conf ${primary && mine ? "need" : ""}`}>
      <div className="head"><KindChip item={item} />{card.tag} · {tx(`the agent paused until ${mine ? "you choose" : `${nameOf(S, item.deciderId)} chooses`}.`, `${mine ? "你" : nameOf(S, item.deciderId)}选定之前，智能体先暂停。`)}{item.later && <span className="chip">{tx("saved for later", "留待稍后")}</span>}</div>
      <div className="mini">{tiles}</div>{acts}
    </div>
  );
}
