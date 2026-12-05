"use client";
import { BecauseLine } from "./Ripple";
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import type { Channel, Finding, Thread } from "@/lib/types";
import { approvedBudget, isMine, kindLabel, kmoney, money, nameOf, titleOf, where, type Item } from "@/lib/decisions";
import { Avatar, useUI } from "./ui";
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
    if (o) await ui.decide("choose", { fid: item.id, i }, { cid: item.cid, win: true, msg: `Going with “${o}”. Saved to team memory.` });
  });
  const confirm = () => item.kind === "finding" && item.finding.options?.length ? pick(sel) : run(async () => {
    if (item.kind === "finding") {
      const v = edRef.current?.value.trim();
      if (editing && v && v !== item.finding.text) await ui.api("edit", { fid: item.id, text: v });
      setEditing(false);
      await ui.decide("approve", { fid: item.id }, { cid: item.cid, win: true });
    } else if (item.kind === "pr") {
      const other = item.card.approvals[item.part === "copy" ? "code" : "copy"];
      await ui.decide("approvePR", { msg: item.msg.id, part: item.part }, { cid: item.cid, win: !!other, msg: other ? `PR #${item.card.pr} shipped. It's in team memory.` : `${item.part === "copy" ? "Copy and look" : "Code"} approved. The other half is next.` });
    } else if (item.kind === "conflict") {
      const keep = opts[sel] as { id: string; label?: string } | undefined;
      if (keep) await ui.decide("resolve", { conflict: item.id, keep: keep.id }, { cid: item.cid, win: true, msg: keep.label ? `${keep.label}. Saved to team memory.` : undefined });
    } else {
      await ui.decide("resolveInstr", { msg: item.id, i: sel }, { cid: item.cid, win: true, msg: `Going with “${item.card.opts[sel]?.value}”. ${nameOf(S, item.card.agent)} resumed.` });
    }
  });
  const later = () => run(async () => {
    if (item.later || item.kind === "pr") return;
    if (item.kind === "finding") await ui.decide("skip", { fid: item.id }, { cid: item.cid, msg: "Saved for later. The merge report asks once more." });
    else if (item.kind === "conflict") await ui.decide("resolve", { conflict: item.id, keep: "both" }, { cid: item.cid, msg: "Kept both for now. It comes back in the merge report." });
    else await ui.decide("laterInstr", { msg: item.id }, { cid: item.cid, msg: "Saved for later. The agent stays paused until someone chooses." });
  });
  const reject = () => run(async () => { await ui.decide("reject", { fid: item.id }, { cid: item.cid, msg: "Rejected. Agents won't build on it." }); });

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
      <span>Waiting on <b style={{ color: "var(--tx)" }}>{nameOf(S, decider)}</b>. They decide this because they own {ownWhat}.</span>
    </div>
  );
  const btnCls = big ? "btn lg" : `btn sm ${primary ? "" : "ghost"}`;
  const keys = (choose: boolean) => big && mine ? (
    <div className="keys"><span><span className="kbd">↵</span> confirm</span>{choose && <span><span className="kbd">←</span><span className="kbd">→</span> choose</span>}{!item.later && <span><span className="kbd">L</span> later</span>}</div>
  ) : null;

  // ---------------------------------------------------------------- Code Agent change (two approvals)
  if (item.kind === "pr") {
    const card = <CodeCard m={item.msg} card={item.card} big={big} primary={primary} focus={item.part} />;
    if (!big) return card;
    return (
      <>
        <h2>{item.part === "copy" ? "Check the copy and look" : "Review the code"} · {item.card.title}</h2>
        <div className="sub2">{nameOf(S, item.msg.author)} built an approved decision. {item.part === "copy" ? "You check what students will see; the code is reviewed separately." : "You review the code; the copy and look are checked separately."}</div>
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
    const suggest = f.suggest && <div className={big ? "sg" : "s"} style={big ? undefined : { marginTop: 6 }}>AI suggests <b className={f.suggest.verdict} style={big ? undefined : { color: f.suggest.verdict === "keep" ? "var(--ok)" : "var(--bad)" }}>{f.suggest.verdict}</b>: {f.suggest.why}</div>;
    const sentBack = f.reason?.startsWith("sent back") && <div className={big ? "sg" : "s"}>{f.reason}</div>;
    const choice = !!f.options?.length;
    const acts = mine && choice ? (
      <div className={big ? "fa" : "acts"} style={{ flexWrap: "wrap" }}>
        {f.options!.map((o, i) => <button key={i} className={big ? `btn lg ${i === sel ? "" : "ghost"}` : `btn sm ${i === sel && primary ? "" : "ghost"}`} disabled={busy} onClick={() => pick(i)}>{o}</button>)}
        <button className="lnk" disabled={busy} onClick={reject}>Reject all</button>
        {!item.later && <button className="lnk" disabled={busy} onClick={later}>Later</button>}
        {keys(true)}
      </div>
    ) : mine ? (
      <div className={big ? "fa" : "acts"}>
        <button className={btnCls} disabled={busy} onClick={confirm}>{editing ? "Save & approve" : "Approve"}</button>
        {!editing && <button className="lnk" onClick={() => setEditing(true)}>Edit</button>}
        {editing && <button className="lnk" onClick={() => setEditing(false)}>Cancel edit</button>}
        <button className="lnk" disabled={busy} onClick={reject}>Reject</button>
        {!item.later && <button className="lnk" disabled={busy} onClick={later}>Later</button>}
        {keys(false)}
      </div>
    ) : waitNote;
    if (big) return (
      <>
        <h2>{nameOf(S, f.author)} {choice ? "needs a choice" : "proposes"}</h2>
        <div className="sub2">{choice ? "Pick one. Every agent builds on it from now on." : "Approve it and every agent builds on it from now on."}</div>
        <div className="big1"><Avatar id={f.author} size="lg" />{text}{f.amount ? <span className="a">{money(f.amount, cur)}</span> : <span className="a dim" style={{ fontSize: 13 }}>no cost</span>}</div>
        <BecauseLine f={f} big />{suggest}{sentBack}{acts}
      </>
    );
    return (
      <div className={`ic ${primary && mine ? "need" : ""}`}>
        <div className="row"><div style={{ flex: 1, minWidth: 0 }}>{text}<div className="s">{choice ? "Choose one" : f.kind} · {nameOf(S, f.author)}{item.later ? " · saved for later" : ""}{f.edited ? " · edited" : ""}</div></div>{f.amount ? <span className="a">{money(f.amount, cur)}</span> : null}</div>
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
              <div className="opt"><div className="w">{big && <Avatar id={f.author} size="sm" />}↳ {tname(S, f)} · {nameOf(S, f.author)}</div><div className="t">{f.text}</div><div className="w">owner {nameOf(S, (S.conts[f.tid] as Thread)?.ownerId)}{S.people[(S.conts[f.tid] as Thread)?.ownerId]?.role ? ` · ${S.people[(S.conts[f.tid] as Thread)?.ownerId]?.role}` : ""}</div></div>
            </span>
          ))}
        </div>
      );
      const choiceTiles = ch2.map((o, i) => (
        <button key={o.id} className={`tile ${sel === i ? "sel" : ""}`} onClick={() => ui.setSel(item.id, i)}><span className="r" /><div className="t" style={big ? { fontSize: 15 } : undefined}>{o.label}</div></button>
      ));
      const acts = mine ? (
        <div className={big ? "fa" : "acts"}>
          <button className={btnCls} disabled={busy} onClick={confirm}>{ch2[sel]?.label || "Choose"}</button>
          {c.state === "open" && <button className="lnk" disabled={busy} onClick={later}>Keep both for now</button>}
          {keys(true)}
        </div>
      ) : waitNote;
      const sub = `The plan and the codebase disagree on time. ${mine ? `You decide because you own #${ch?.name}.` : ""}`;
      if (big) return (<><h2>{c.note}</h2><div className="sub2">{sub}</div>{pair}<div className="tiles">{choiceTiles}</div>{acts}</>);
      return (
        <div className={`ic conf ${primary && mine ? "need" : ""}`}>
          <div className="head"><KindChip item={item} />{c.note}.{item.later && <span className="chip">kept both for now</span>}</div>
          {pair}<div className="mini">{choiceTiles}</div>{acts}
        </div>
      );
    }
    const chosen = fs[sel];
    const room = (f: Finding) => cap - approvedBudget(S, c.channelId, [f.id]) - (f.amount || 0);
    const others = (f: Finding) => fs.filter((o) => o.id !== f.id && o.status !== "approved");
    const label = chosen ? `Keep ${tname(S, chosen)}` : "Keep";
    const bar = isBudget && chosen && cap ? (() => {
      const base = approvedBudget(S, c.channelId, [chosen.id]);
      const a = chosen.amount || 0;
      const rest = cap - base - a;
      const tot = Math.max(cap, base + a);
      const ot = others(chosen);
      return (
        <>
          <div className={`bar ${big ? "" : "thin"}`}><i className="g" style={{ width: `${(base / tot) * 100}%` }} /><i className={rest < 0 ? "x" : "p"} style={{ width: `${(a / tot) * 100}%` }} /><i className="q" style={{ width: `${(Math.max(0, rest) / tot) * 100}%` }} /></div>
          <div className="bl"><span>{base ? `${kmoney(base, cur)} approved + ` : ""}{kmoney(a, cur)} {tname(S, chosen)}{ot.length ? ` + ${kmoney(Math.max(0, rest), cur)} for ${[...new Set(ot.map((o) => tname(S, o)))].join(" & ")}'s re-plan` : ""}</span><span>{rest < 0 ? <span className="badc">over by {kmoney(-rest, cur)}</span> : `fits ${kmoney(cap, cur)}`}</span></div>
        </>
      );
    })() : null;
    const tiles = fs.map((f, i) => (
      <button key={f.id} className={`tile ${sel === i ? "sel" : ""}`} onClick={() => ui.setSel(item.id, i)}>
        <span className="r" />
        <div className="w">{big && <Avatar id={f.author} size="sm" />}↳ {tname(S, f)} · {big ? "owner " : ""}{nameOf(S, (S.conts[f.tid] as Thread)?.ownerId)}{f.status === "approved" ? " · approved" : ""}</div>
        <div className="t">{f.text}</div>
        {f.amount != null && <div className="a">{money(f.amount, cur)}</div>}
        {big && isBudget && others(f).length > 0 && <div className="o">{[...new Set(others(f).map((o) => nameOf(S, o.author)))].join(" & ")} re-plan{new Set(others(f).map((o) => o.author)).size > 1 ? "" : "s"} to fit {money(Math.max(0, room(f)), cur)}</div>}
      </button>
    ));
    const quote = big ? (() => {
      const tids = new Set(fs.map((f) => f.tid));
      const q = [...tids].flatMap((t) => S.conts[t]?.messages || []).filter((m) => m.atype === "person" && m.author !== me && !m.text.startsWith("/")).sort((a, b) => b.at - a.at)[0];
      return q ? <div className="quote"><Avatar id={q.author!} size="sm" /><span>{nameOf(S, q.author)} in {where(S, q.cid)}: “{q.text.replace(/@\w+\s*/g, "").slice(0, 140)}”</span></div> : null;
    })() : null;
    const sub = isBudget
      ? `Pick what to keep. The other agent re-plans to fit what's left.${mine ? ` You decide because you own #${ch?.name}.` : ""}`
      : `${c.note ? c.note + ". " : ""}Keep one; the other is set aside.`;
    const acts = mine ? (
      <div className={big ? "fa" : "acts"}>
        <button className={btnCls} disabled={busy || !chosen} onClick={confirm}>{label}</button>
        {c.state === "open" && <button className="lnk" disabled={busy} onClick={later}>Keep both for now</button>}
        {keys(fs.length > 1)}
      </div>
    ) : waitNote;
    if (big) return (<><h2>{titleOf(S, item)}</h2><div className="sub2">{sub}</div><div className="tiles">{tiles}</div>{bar}{quote}{acts}</>);
    return (
      <div className={`ic conf ${primary && mine ? "need" : ""}`}>
        <div className="head"><KindChip item={item} />{isBudget ? `${fs.map((f) => kmoney(f.amount || 0, cur)).join(" + ")} of ${kmoney(cap, cur)}. Pick one to keep.` : sub}{item.later && <span className="chip">kept both for now</span>}</div>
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
      <div className="w">{big && <Avatar id={o.by} size="sm" />}asked by {nameOf(S, o.by)}</div>
      <div className="t" style={big ? { fontSize: 16 } : undefined}>{o.value}</div>
    </button>
  ));
  const acts = mine ? (
    <div className={big ? "fa" : "acts"}>
      <button className={btnCls} disabled={busy} onClick={confirm}>Use “{card.opts[sel]?.value}”</button>
      {!item.later && <button className="lnk" disabled={busy} onClick={later}>Later</button>}
      {keys(true)}
    </div>
  ) : waitNote;
  if (big) return (<><h2>{agentName} got two different instructions</h2><div className="sub2">About {card.tag}. The agent paused until you choose.</div><div className="tiles">{tiles}</div>{acts}</>);
  return (
    <div className={`ic conf ${primary && mine ? "need" : ""}`}>
      <div className="head"><KindChip item={item} />{card.tag} · the agent paused until {mine ? "you choose" : `${nameOf(S, item.deciderId)} chooses`}.{item.later && <span className="chip">saved for later</span>}</div>
      <div className="mini">{tiles}</div>{acts}
    </div>
  );
}
