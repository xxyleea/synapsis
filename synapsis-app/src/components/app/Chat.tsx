"use client";
import { useEffect, useRef, useState } from "react";
import type { Card, Channel, Finding, Msg, PRCard, PublicState, Thread } from "@/lib/types";
import { chatPrimary, kmoney, money, nameOf, where, type ClashCard, type Item } from "@/lib/decisions";
import { DecisionCard } from "./DecisionCard";
import { CodeCard } from "./CodeCard";
import { parentOf } from "@/lib/tree";
import { Avatar, COMMANDS, Fmt, Typing, hhmm, useUI } from "./ui";
import { isZhUI, kindTx, tx } from "@/lib/i18n";

function findMsg(S: PublicState, id: string) {
  for (const c of Object.values(S.conts)) {
    const m = c.messages.find((x) => x.id === id);
    if (m) return m;
  }
  return null;
}

export function Chat({ cid }: { cid: string }) {
  const ui = useUI();
  const { S, me } = ui;
  const c = S.conts[cid];
  const listRef = useRef<HTMLDivElement>(null);
  const msgs = c.messages.filter((m) => !m.visibleTo || m.visibleTo === me);
  const count = msgs.length;
  const lastType = msgs[count - 1]?.card?.type;
  const typing = (S.typing[cid] || []).filter((x) => S.agents[x] || S.people[x]);
  const prim = chatPrimary(ui.items, cid);

  // Follow new messages while the reader is at the bottom, measured before the update (a tall
  // new card would otherwise push them past any threshold). Your own messages always scroll.
  const stick = useRef(true);
  const lastAuthor = msgs[count - 1]?.author;
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const on = () => { stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120; };
    el.addEventListener("scroll", on, { passive: true });
    // Cards can grow after they land (findings fill in, a card expands): keep the bottom in view.
    const ro = new ResizeObserver(() => { if (stick.current) el.scrollTop = el.scrollHeight; });
    const watch = () => { ro.disconnect(); Array.from(el.children).forEach((c) => ro.observe(c)); };
    const mo = new MutationObserver(watch);
    mo.observe(el, { childList: true });
    watch();
    return () => { el.removeEventListener("scroll", on); ro.disconnect(); mo.disconnect(); };
  }, []);
  useEffect(() => {
    const el = listRef.current;
    if (el && (stick.current || lastAuthor === me || lastType === "merged")) { el.scrollTop = el.scrollHeight; stick.current = true; }
  }, [count, typing.length, lastType, lastAuthor, me]);
  useEffect(() => {
    if (listRef.current && !ui.flash) { listRef.current.scrollTop = listRef.current.scrollHeight; stick.current = true; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cid]);

  const tryHint = c.type === "channel" && S.slug.startsWith("try-");
  return (
    <>
      {tryHint && (
        <div className="tryhint">
          {isZhUI()
            ? <><b>试试：</b><span>1 · 用 <span className="men">@</span> 指挥智能体</span><span>2 · 用 ✓ 批准一张卡片</span><span>3 · 问 <span className="men">@Coordinator</span> 我们的计划是什么？</span></>
            : <><b>Try it:</b><span>1 · Steer an agent with <span className="men">@</span></span><span>2 · Approve a finding with ✓</span><span>3 · Ask <span className="men">@Coordinator</span> what&apos;s our plan?</span></>}
        </div>
      )}
      <div className="feed" ref={listRef}>
        {msgs.length ? msgs.map((m) => <MsgView key={m.id} m={m} prim={prim} />) : (
          <div className="ev"><span className="l" />{c.type === "channel" ? (c.goal ? tx("No messages yet · press Split above, or ask @Coordinator to split the goal", "还没有消息 · 点上方的“拆分”，或让 @Coordinator 拆分目标") : tx("No messages yet · set a goal with /goal what you're doing · budget HK$50k", "还没有消息 · 用 /goal 设定目标 · budget HK$50k")) : tx("No messages yet", "还没有消息")}<span className="l" /></div>
        )}
      </div>
      {c.type === "thread" && (c as Thread).merged && (
        <div className="mergedbar">
          <span>{tx("Merged into ", "已合并到 ")}<button className="lnk" onClick={() => ui.gotoMsg(parentOf(S, c.id) || (c as Thread).channelId, (c as Thread).merged!.msg)}>{where(S, parentOf(S, c.id) || (c as Thread).channelId)}</button>{tx(` by ${nameOf(S, (c as Thread).merged!.by)}. Its decisions are in team memory.`, `，由 ${nameOf(S, (c as Thread).merged!.by)} 合并。它的决策已存入团队记忆。`)}</span>
          <button className="btn sm ghost" onClick={() => ui.api("reopen", { tid: c.id })}>{tx("Reopen", "重新打开")}</button>
        </div>
      )}
      <div className="typingrow">{typing.length ? <>{typing.map((x) => nameOf(S, x)).join(tx(", ", "、"))} {tx(typing.length > 1 ? "are typing" : "is typing", "正在输入")} <Typing /></> : null}</div>
      <Composer cid={cid} />
    </>
  );
}

function MsgView({ m, prim }: { m: Msg; prim?: string }) {
  const ui = useUI();
  const { S, me } = ui;
  const fl = ui.flash === m.id ? " flash" : "";
  const priv = m.visibleTo ? <span className="tm">{tx(" · only you can see this", " · 仅你可见")}</span> : null;
  if (m.atype === "system" && m.card?.type === "conflict") return <ConflictMsg m={m} prim={prim} />;
  if (m.atype === "system") {
    return (
      <div className={`ev${fl}${m.visibleTo ? " priv" : ""}`} data-mid={m.id} style={{ flexDirection: m.card ? "column" : undefined }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, width: "100%" }}><span className="l" /><span><Fmt text={m.text} />{priv}</span><span className="l" /></div>
        {m.card && <CardView m={m} card={m.card} prim={prim} />}
      </div>
    );
  }
  const r = m.replyTo ? findMsg(S, m.replyTo) : null;
  const steeredFrom = m.steeredFrom ? S.conts[m.steeredFrom.cid] : null;
  return (
    <div className={`m${fl}`} data-mid={m.id}>
      <Avatar id={m.author || ""} size="lg" />
      <div className="b">
        {r && r.cid !== m.cid && <div className="rq" onClick={() => ui.gotoMsg(r.cid, r.id)}>{tx("replying to ", "回复 ")}<b>{nameOf(S, r.author)}</b>{tx(` in ${where(S, r.cid)}: `, `（${where(S, r.cid)}）：`)}{r.text.slice(0, 80)}</div>}
        {steeredFrom && <div className="steer">↪ {tx(`steered from ${where(S, steeredFrom.id)} by ${nameOf(S, m.steeredFrom!.by)}`, `${nameOf(S, m.steeredFrom!.by)} 从 ${where(S, steeredFrom.id)} 下的指令`)}</div>}
        <div className="hd"><b>{nameOf(S, m.author)}</b>{m.atype === "agent" && <span className="tag">AI</span>}<span className="tm">{hhmm(m.at)}</span>{m.author === me && <span className="tm">{tx("you", "你")}</span>}{priv}</div>
        <p><Fmt text={m.text} /></p>
        {m.card && <CardView m={m} card={m.card} prim={prim} />}
      </div>
    </div>
  );
}

/** Conflict cards are posted by Synapsis in the channel and in each sub-thread involved. */
function ConflictMsg({ m, prim }: { m: Msg; prim?: string }) {
  const ui = useUI();
  const { S } = ui;
  const c = S.conflicts[m.card!.id as string];
  if (!c) return null;
  const ch = S.conts[c.channelId] as Channel;
  const fs = c.findingIds.map((id) => S.findings[id]).filter(Boolean) as Finding[];
  const cur = ch?.caps.currency || "HK$";
  const tn = (f: Finding) => (S.conts[f.tid] as Thread)?.name;
  const item = ui.items.find((i) => i.id === c.id) as Extract<Item, { kind: "conflict" }> | undefined;
  const here = m.cid === c.channelId;
  const own = here && ch?.ownerId ? tx(` ${nameOf(S, ch.ownerId)} owns #${ch.name}, so it's their call.`, `#${ch.name} 由 ${nameOf(S, ch.ownerId)} 负责，由 TA 来决定。`) : "";
  const text = isZhUI() ? (c.kind === "time"
    ? `${c.note}。${own}`
    : c.kind === "budget"
    ? `注意：${[...new Set(fs.map((f) => `↳ ${tn(f)}`))].join(" 和 ")} 加起来是 ${money(c.total ?? fs.reduce((a, f) => a + (f.amount || 0), 0), cur)}，预算是 ${money(c.cap ?? ch?.caps.budget, cur)}。${own}`
    : `这两张卡片可能互相矛盾${c.note ? `：${c.note}` : "。"}`) : c.kind === "time"
    ? `${c.note}.${here && ch?.ownerId ? ` ${nameOf(S, ch.ownerId)} owns #${ch.name}, so it's their call.` : ""}`
    : c.kind === "budget"
    ? `Heads up: ${[...new Set(fs.map((f) => `↳ ${tn(f)}`))].join(" and ")} together come to ${money(c.total ?? fs.reduce((a, f) => a + (f.amount || 0), 0), cur)}. The budget is ${money(c.cap ?? ch?.caps.budget, cur)}.${here && ch?.ownerId ? ` ${nameOf(S, ch.ownerId)} owns #${ch.name}, so it's their call.` : ""}`
    : `These two findings may contradict each other${c.note ? `: ${c.note}` : "."}`;
  let card: React.ReactNode;
  if (c.state === "resolved") {
    card = (
      <div className="ic">
        <div className="res">
          {c.kind !== "time" && fs.map((f, i) => (
            <span key={f.id} style={{ display: "contents" }}>
              {i > 0 && <span className="x">VS</span>}
              <div className={`o ${f.status === "approved" ? "kept" : "lost"}`}>↳ {tn(f)}{f.amount != null && <b>{kmoney(f.amount, cur)}</b>}</div>
            </span>
          ))}
          <span className="chip ok">✓ {tx("Resolved", "已解决")}{c.resolvedBy ? tx(` by ${nameOf(S, c.resolvedBy)}`, ` · ${nameOf(S, c.resolvedBy)}`) : ""}{c.resolution ? ` · ${c.resolution}` : ""}</span>
        </div>
      </div>
    );
  } else if (!here) {
    card = (
      <div className="ic">
        <div className="acts" style={{ marginTop: 0 }}>
          <span className="chip bad">{tx(`${c.kind === "budget" ? "Over budget" : c.kind === "time" ? "Time conflict" : "Conflict"} with ${fs.filter((f) => f.tid !== m.cid).map((f) => `↳ ${tn(f)}`).join(", ")}`, `与 ${fs.filter((f) => f.tid !== m.cid).map((f) => `↳ ${tn(f)}`).join("、")} ${c.kind === "budget" ? "超出预算" : c.kind === "time" ? "时间冲突" : "冲突"}`)}</span>
          <button className="lnk" onClick={() => ui.gotoMsg(c.channelId, c.msgIds[0])}>{tx(`${ch?.ownerId ? `${nameOf(S, ch.ownerId)} decides` : "Decided"} in #${ch?.name}`, `在 #${ch?.name} 由 ${ch?.ownerId ? nameOf(S, ch.ownerId) : "团队"} 决定`)}</button>
        </div>
      </div>
    );
  } else card = item ? <DecisionCard item={item} size="inline" primary={prim === item.id} /> : null;
  return (
    <div className={`m${ui.flash === m.id ? " flash" : ""}`} data-mid={m.id}>
      <div className="av lg ai" style={{ background: "var(--badS)", color: "var(--bad)", border: 0 }}>!</div>
      <div className="b">
        <div className="hd"><b>Synapsis</b><span className="tag">AUTO</span><span className="tm">{hhmm(m.at)}</span></div>
        <p>{text}</p>
        {card}
      </div>
    </div>
  );
}

function FindingInline({ f, prim }: { f: Finding; prim?: string }) {
  const ui = useUI();
  const { S } = ui;
  const cur = (S.conts[f.channelId] as Channel)?.caps.currency;
  const item = ui.items.find((i) => i.id === f.id);
  if (item) return <DecisionCard item={item} size="inline" primary={prim === item.id} />;
  const conf = Object.values(S.conflicts).find((c) => c.state !== "resolved" && c.findingIds.includes(f.id));
  const amt = f.amount ? <span className="a">{money(f.amount, cur)}</span> : null;
  if (conf && (f.status === "draft" || f.status === "skipped")) {
    const other = conf.findingIds.filter((x) => x !== f.id).map((x) => S.findings[x]).filter(Boolean).map((o) => `↳ ${(S.conts[o.tid] as Thread)?.name}`);
    return (
      <div className="ic">
        <div className="row"><div style={{ flex: 1, minWidth: 0 }}><div className="t">{f.text}</div><div className="s">{kindTx(f.kind)} · {nameOf(S, f.author)}</div></div>{amt}</div>
        <div className="acts"><span className="chip bad">{tx(`${conf.kind === "budget" ? "Over budget" : conf.kind === "time" ? "Time conflict" : "Conflicts"} with ${other.join(", ")}`, `与 ${other.join("、")} ${conf.kind === "budget" ? "超出预算" : conf.kind === "time" ? "时间冲突" : "冲突"}`)}</span><button className="lnk" onClick={() => ui.gotoMsg(conf.channelId, conf.msgIds[0])}>{tx(`${(S.conts[conf.channelId] as Channel)?.ownerId ? `${nameOf(S, (S.conts[conf.channelId] as Channel).ownerId)} decides` : "Decided"} in #${(S.conts[conf.channelId] as Channel)?.name}`, `在 #${(S.conts[conf.channelId] as Channel)?.name} 由 ${nameOf(S, (S.conts[conf.channelId] as Channel)?.ownerId)} 决定`)}</button></div>
      </div>
    );
  }
  if (f.status === "approved") return (
    <div className="ic"><div className="row"><div style={{ flex: 1, minWidth: 0 }}><div className="t">{f.text}</div><div className="s">{nameOf(S, f.author)} · {tx(`approved by ${nameOf(S, f.decidedBy)}`, `${nameOf(S, f.decidedBy)} 批准`)}{f.decidedAt ? ` · ${hhmm(f.decidedAt)}` : ""}</div></div>{amt}<span className="chip ok">✓ {tx("In team memory", "已存入团队记忆")}</span></div></div>
  );
  return (
    <div className="ic done rej"><div className="row"><div style={{ flex: 1, minWidth: 0 }}><div className="t">{f.text}</div><div className="s">{f.status === "superseded" ? tx(`Replaced · ${f.reason || "a newer version exists"}`, `已替换 · ${f.reason || "有更新的版本"}`) : f.reason || tx("Rejected", "已否决")}</div></div>{amt}</div></div>
  );
}

function CardView({ m, card, prim }: { m: Msg; card: Card; prim?: string }) {
  const ui = useUI();
  const { S } = ui;
  switch (card.type) {
    case "findings":
      return <>{(card.ids as string[]).map((id) => S.findings[id] && <FindingInline key={id} f={S.findings[id]} prim={prim} />)}</>;
    case "iconflict": {
      const cc = card as ClashCard;
      const item = ui.items.find((i) => i.id === m.id);
      if (item) return <DecisionCard item={item} size="inline" primary={prim === item.id} />;
      const chosen = cc.opts[cc.chosen ?? 0];
      return (
        <div className="ic">
          <div className="res">
            {cc.opts.map((o, i) => (
              <span key={i} style={{ display: "contents" }}>
                {i > 0 && <span className="x">VS</span>}
                <div className={`o ${cc.chosen === i ? "kept" : "lost"}`}>{o.value}<span className="dim" style={{ display: "block", fontSize: 12 }}>{tx(`asked by ${nameOf(S, o.by)}`, `${nameOf(S, o.by)} 提出`)}</span></div>
              </span>
            ))}
            <span className="chip ok">✓ {chosen?.value}{cc.by ? tx(` · chosen by ${nameOf(S, cc.by)}`, ` · ${nameOf(S, cc.by)} 选定`) : ""}</span>
          </div>
        </div>
      );
    }
    case "code":
      return <CodeCard m={m} card={card as PRCard} primary={!!prim?.startsWith(m.id + ":")} />;
    case "split": {
      const items = card.items as { name: string; task: string; owner: string }[];
      return (
        <div className="ic">
          <div className="head"><span className="chip acc">{tx("Proposed split", "拆分方案")}</span>{tx("Each sub-thread gets an owner and an agent.", "每个子频道都有一位负责人和一个智能体。")}</div>
          <ul>{items.map((it) => <li key={it.name}><b>↳ {it.name}</b> <span className="mut">· {it.task === it.name || /[\u4e00-\u9fff]/.test(it.name) ? "" : `${it.task} · `}{tx(`owner ${nameOf(S, it.owner)}`, `负责人 ${nameOf(S, it.owner)}`)}</span></li>)}</ul>
          {card.state === "pending" ? (
            <div className="acts">
              <button className="btn sm" onClick={() => ui.decide("confirmSplit", { msg: m.id }, { msg: tx("Split confirmed. Agents are starting.", "拆分已确认，智能体开始工作。") })}>{tx("Create sub-threads", "创建子频道")}</button>
              <button className="lnk" onClick={() => ui.setModal({ type: "split", cid: m.cid })}>{tx("Change it", "修改")}</button>
              <button className="lnk" onClick={() => ui.api("cancelSplit", { msg: m.id })}>{tx("Cancel", "取消")}</button>
            </div>
          ) : <div className="s" style={{ marginTop: 8 }}>{card.state === "confirmed" ? tx("✓ Created", "✓ 已创建") : tx("Cancelled", "已取消")}</div>}
        </div>
      );
    }
    case "threads":
    case "jump": {
      const ids = card.type === "jump" ? [card.cid as string] : (card.ids as string[]);
      return <div className="jumps">{ids.filter((id) => S.conts[id]).map((id) => <button key={id} className="chip" onClick={() => ui.go(id)}>↳ {(S.conts[id] as Thread).name} · {nameOf(S, (S.conts[id] as Thread).ownerId)}</button>)}</div>;
    }
    case "plan": {
      const ids = (card.ids as string[]).filter((id) => S.findings[id]);
      return (
        <div className="ic">
          <div className="head"><span className="chip ok">{tx("Plan", "计划")}</span>{tx("Built only from approved decisions.", "只根据已批准的决策整理。")}</div>
          <ol>{ids.map((id) => {
            const f = S.findings[id];
            return <li key={id} style={f.status !== "approved" ? { textDecoration: "line-through", color: "var(--dim)" } : undefined}>{f.text}{f.amount ? ` · ${money(f.amount)}` : ""}<span className="src" onClick={() => ui.gotoMsg(f.tid, f.msg)}>{where(S, f.tid)} · {tx(`approved by ${nameOf(S, f.decidedBy)}`, `${nameOf(S, f.decidedBy)} 批准`)}{f.shipped ? <> · <span style={{ color: "var(--acc)" }}>{tx(`shipped in ${f.shipped}`, `已在 ${f.shipped} 上线`)}</span></> : null}</span></li>;
          })}</ol>
        </div>
      );
    }
    case "merged": {
      const groups = (card.groups as { tid: string; kept: string[]; open: number }[]).filter((g) => S.conts[g.tid]);
      return (
        <div className="ic mergedc">
          <div className="head"><span className="chip">{tx("Merged", "已合并")}</span>{tx(`${groups.length} sub-thread${groups.length === 1 ? "" : "s"} folded in here. Their decisions are in team memory.`, `${groups.length} 个子频道已合并到这里。它们的决策已存入团队记忆。`)}</div>
          {groups.map((g) => {
            const t = S.conts[g.tid] as Thread;
            return (
              <div key={g.tid} className="mg">
                <button className="src" onClick={() => ui.go(g.tid)}>↳ {t.name} · {nameOf(S, t.ownerId)}{t.merged ? "" : tx(" · reopened", " · 已重新打开")}</button>
                <ul>{g.kept.filter((id) => S.findings[id]).map((id) => { const f = S.findings[id]; return <li key={id}>{f.text}{f.amount ? ` · ${money(f.amount)}` : ""}{f.shipped ? <span className="dim">{tx(` · shipped in ${f.shipped}`, ` · 已在 ${f.shipped} 上线`)}</span> : null}</li>; })}</ul>
                {!g.kept.length && <div className="dim">{tx("No decisions kept.", "没有保留的决策。")}</div>}
                {g.open > 0 && <div className="dim">{tx(`${g.open} not decided, still in the sub-thread`, `${g.open} 项未决定，仍留在子频道里`)}</div>}
              </div>
            );
          })}
          <button className="lnk" onClick={() => ui.setModal({ type: "export" })}>{tx("Export as Markdown ↓", "导出为 Markdown ↓")}</button>
        </div>
      );
    }
    case "summary":
      return <div className="ic"><ul>{(card.lines as string[]).map((l, i) => <li key={i}>{l}</li>)}</ul></div>;
    case "help":
      return (
        <div className="ic"><ul>
          {COMMANDS.map((x) => <li key={x.c}><span className="cmd">{x.c}</span> <span className="dim">{x.a}</span> · {x.d}</li>)}
          <li><span className="men">@Agent</span> steer any agent from anywhere</li>
          <li><span className="men">@checkconflict</span> run the AI conflict check now</li>
          <li><span className="men">@Name</span> take over growth · hand a sub-thread to someone</li>
        </ul></div>
      );
  }
  return null;
}

// ------------------------------------------------------------------ composer
type Ac = { items: { ins: string; label: React.ReactNode; d: string; from: number }[]; sel: number; pos: number };

function Composer({ cid }: { cid: string }) {
  const ui = useUI();
  const { S } = ui;
  const [v, setV] = useState("");
  const [ac, setAc] = useState<Ac | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const c = S.conts[cid];
  useEffect(() => { ref.current?.focus(); }, [cid]);

  function compute(val: string, pos: number) {
    const before = val.slice(0, pos);
    let m: RegExpMatchArray | null;
    let items: Ac["items"] = [];
    if ((m = before.match(/^\/([\w-]*)$/))) {
      const q = m[1].toLowerCase();
      items = COMMANDS.filter((x) => x.c.slice(1).startsWith(q)).map((x) => ({ ins: x.c + " ", label: <><span className="cmd">{x.c}</span> <span className="dim">{x.a}</span></>, d: x.d, from: 0 }));
    } else if ((m = before.match(/(^|\s)@(\w*)$/))) {
      const q = m[2].toLowerCase();
      const from = pos - m[2].length - 1;
      const all = [
        ...Object.values(S.agents).map((a) => ({ h: a.handle, d: `AI · ${a.threadId ? where(S, a.threadId) : "whole server"}` })),
        ...Object.values(S.people).map((p) => ({ h: p.handle, d: "person" })),
        { h: "checkconflict", d: "run the AI conflict check" },
      ];
      items = all.filter((x) => x.h.toLowerCase().startsWith(q)).map((x) => ({ ins: "@" + x.h + " ", label: <span className="men">@{x.h}</span>, d: x.d, from }));
    }
    setAc(items.length ? { items, sel: 0, pos } : null);
  }
  function pick(i: number) {
    if (!ac) return;
    const x = ac.items[i];
    const nv = v.slice(0, x.from) + x.ins + v.slice(ac.pos);
    setV(nv);
    setAc(null);
    window.setTimeout(() => { ref.current?.focus(); const p = x.from + x.ins.length; ref.current?.setSelectionRange(p, p); }, 0);
  }
  async function send() {
    const t = v.trim();
    if (!t) return;
    setV("");
    setAc(null);
    await ui.api("send", { cid, text: t });
  }
  const agent = c.type === "thread" ? S.agents[c.agents[0]] : null;
  return (
    <div className="comp">
      {ac && (
        <div className="ac">
          {ac.items.map((x, i) => <div key={i} className={i === ac.sel ? "sel" : ""} onMouseDown={(e) => { e.preventDefault(); pick(i); }}>{x.label}<small>{x.d}</small></div>)}
        </div>
      )}
      <input
        ref={ref}
        value={v}
        autoComplete="off"
        placeholder={isZhUI() ? (c.type === "thread" ? `发消息到 ↳ ${c.name}${agent ? `，或 @${agent.handle} 下指令` : ""}` : `发消息到 #${(c as Channel).name}，或 @Coordinator`) : c.type === "thread" ? `Message ↳ ${c.name}${agent ? `, or @${agent.handle} to steer it` : ""}` : `Message #${(c as Channel).name}, or @Coordinator`}
        onChange={(e) => { setV(e.target.value); compute(e.target.value, e.target.selectionStart || e.target.value.length); }}
        onBlur={() => window.setTimeout(() => setAc(null), 150)}
        onKeyDown={(e) => {
          if (ac && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); setAc({ ...ac, sel: (ac.sel + (e.key === "ArrowDown" ? 1 : -1) + ac.items.length) % ac.items.length }); return; }
          if (ac && (e.key === "Tab" || e.key === "Enter")) { e.preventDefault(); pick(ac.sel); return; }
          if (e.key === "Escape") { setAc(null); return; }
          if (e.key === "Enter") { e.preventDefault(); send(); }
        }}
      />
      <span className="hint"><span className="kbd">@</span>{tx("steer", "指挥")} <span className="kbd">/</span>{tx("commands", "命令")}</span>
    </div>
  );
}
