"use client";
import { useEffect, useRef, useState } from "react";
import type { Channel } from "@/lib/types";
import { approvedBudget, isMine, kmoney, nameOf, threadsOf, titleOf, where, type Item } from "@/lib/decisions";
import { DecisionCard, KindChip, type CardActs } from "./DecisionCard";
import { Typing, hhmm, useUI } from "./ui";
import { isZhUI, tx } from "@/lib/i18n";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function greeting() {
  const h = new Date().getHours();
  if (isZhUI()) return h < 5 ? "这么晚还在忙" : h < 12 ? "早上好" : h < 18 ? "下午好" : "晚上好";
  return h < 5 ? "Working late" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export function Home() {
  const ui = useUI();
  const { S, me, items } = ui;
  const actRef = useRef<CardActs | null>(null);
  const [outId, setOutId] = useState<string | null>(null);
  const homeRef = useRef<HTMLDivElement>(null);

  const mineOpen = items.filter((i) => isMine(i, me) && !i.later);
  const mineLater = items.filter((i) => isMine(i, me) && i.later);
  const others = items.filter((i) => !isMine(i, me));
  const picked = ui.pick ? items.find((i) => i.id === ui.pick) : undefined;
  const cur = picked || mineOpen[0] || null;
  const curId = cur?.id;

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) || document.querySelector(".ov")) return;
      if (e.key === "Enter" && t.tagName === "BUTTON" && t.closest(".focus, .queue")) return; // let the focused button act
      const a = actRef.current;
      if (!a || !a.mine) return;
      if (e.key === "Enter") { e.preventDefault(); a.confirm(); }
      else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && a.canChoose) { e.preventDefault(); a.toggle(e.key === "ArrowLeft" ? -1 : 1); }
      else if (e.key.toLowerCase() === "l" && !a.isLater && !e.metaKey && !e.ctrlKey) a.later();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => { if (!curId) actRef.current = null; }, [curId]);

  const before = async () => {
    if (!cur) return;
    const id = cur.id;
    setOutId(id);
    window.setTimeout(() => setOutId((x) => (x === id ? null : x)), 1500);
    await sleep(200);
  };

  const threadsNeeding = new Set(mineOpen.map((i) => i.cid)).size;
  const sub = isZhUI() ? (mineOpen.length ? `${threadsNeeding} 个频道里有 ${mineOpen.length} 项决策等你处理。你决定的同时，智能体会继续工作。` : others.length ? "目前没有需要你处理的事。队友还有几项要决定。" : "目前没有需要你处理的事。") : mineOpen.length
    ? `${mineOpen.length} decision${mineOpen.length > 1 ? "s" : ""} in ${threadsNeeding} thread${threadsNeeding > 1 ? "s" : ""} need${mineOpen.length > 1 ? "" : "s"} you. Agents keep working while you decide.`
    : others.length ? "Nothing needs you right now. Teammates have a few calls to make." : "Nothing needs you right now.";
  const busy = Object.entries(S.typing).flatMap(([cid, ids]) => (S.conts[cid] ? ids.map((id) => ({ cid, id })) : []));
  const me1 = S.people[me];

  const row = (x: Item, mode: "mine" | "later" | "other") => (
    <button key={x.id} className={`q ${mode === "other" ? "other" : ""}`} onClick={() => { ui.setPick(x.id); homeRef.current?.scrollTo({ top: 0, behavior: "smooth" }); }}>
      <KindChip item={x} />
      <div style={{ minWidth: 0 }}>
        <div className="t">{titleOf(S, x)}</div>
        <div className="s">{where(S, x.cid)}{x.kind === "finding" ? ` · ${nameOf(S, x.finding.author)}` : x.kind === "pr" ? ` · ${nameOf(S, x.msg.author)}` : ""}</div>
      </div>
      <span className="r">{mode === "other" ? tx(`${nameOf(S, x.deciderId)} decides →`, `由 ${nameOf(S, x.deciderId)} 决定 →`) : mode === "later" ? tx("later →", "稍后 →") : tx("open →", "打开 →")}</span>
    </button>
  );

  let body: React.ReactNode;
  const blank = !threadsOf(S).length && !items.length && !Object.values(S.findings).some((f) => f.status === "approved");
  if (cur) {
    const restOpen = mineOpen.filter((x) => x.id !== cur.id);
    body = (
      <>
        <div key={cur.id} className={`focus ${outId === cur.id ? "out" : ""}`}>
          <div className="ft">
            <KindChip item={cur} />
            <span>{where(S, cur.cid)} · {cur.kind === "finding" ? nameOf(S, cur.finding.author) : cur.kind === "clash" ? nameOf(S, cur.card.agent) : cur.kind === "pr" ? nameOf(S, cur.msg.author) : tx("raised by Synapsis", "由 Synapsis 提出")}</span>
            <button className="lnk x" onClick={() => ui.go(cur.cid)}>{tx(`Open in ${where(S, cur.cid)} ↗`, `在 ${where(S, cur.cid)} 中打开 ↗`)}</button>
          </div>
          <DecisionCard item={cur} size="big" actRef={actRef} before={before} />
        </div>
        {restOpen.length > 0 && <div className="queue"><span className="lbl">{tx("Also waiting", "还在等你")} · {restOpen.length}</span>{restOpen.map((x) => row(x, "mine"))}</div>}
        {mineLater.filter((x) => x.id !== cur.id).length > 0 && <div className="queue"><span className="lbl">{tx("Saved for later", "留待稍后")} · {mineLater.filter((x) => x.id !== cur.id).length}</span>{mineLater.filter((x) => x.id !== cur.id).map((x) => row(x, "later"))}</div>}
        {others.filter((x) => x.id !== cur.id).length > 0 && <div className="queue"><span className="lbl">{tx("Waiting on teammates", "等队友决定")} · {others.filter((x) => x.id !== cur.id).length}</span>{others.filter((x) => x.id !== cur.id).map((x) => row(x, "other"))}</div>}
      </>
    );
  } else if (blank) {
    const ch = S.conts[S.channelOrder[0]] as Channel;
    body = (
      <div className="focus">
        <div className="done-v" style={{ paddingTop: 20 }}>
          <h2>{tx("Start your first round", "开始第一轮")}</h2>
          <div className="sub">{tx("Three steps. Everything you approve becomes memory every agent shares.", "三步。你批准的一切都会成为所有智能体共享的记忆。")}</div>
        </div>
        <div className="start">
          {ch.goal
            ? <div className="s1"><b>1 · Goal is set</b>{ch.goal}</div>
            : <div className="s1"><b>1 · Set the goal</b>In #{ch.name}, type <span className="cmd">/goal</span> what you&apos;re doing · budget HK$50k</div>}
          <div className="s1"><b>2 · Split the work</b>Press Split in the top bar. Each sub-thread gets an owner and an agent.</div>
          <div className="s1"><b>3 · Decide</b>Agents post proposals. They show up here, one at a time.</div>
        </div>
        <div className="fa" style={{ justifyContent: "center" }}><button className="btn lg" onClick={() => ui.go(ch.id)}>{tx("Open", "打开")} #{ch.name}</button></div>
      </div>
    );
  } else {
    const main = S.conts[S.channelOrder[0]] as Channel;
    const approved = Object.values(S.findings).filter((f) => f.status === "approved");
    const lastDecision = Math.max(0, ...approved.map((f) => f.decidedAt || 0));
    const merge = [...S.history].reverse().find((h) => h.action === "merge");
    const merged = merge && merge.at >= lastDecision ? merge : null;
    const byMe = S.history.filter((h) => h.actor === me && ["approved", "rejected", "conflict"].includes(h.action)).length;
    body = (
      <>
        <div className="focus">
          <div className="done-v">
            <div className="ring">✓</div>
            <h2>{merged ? tx(`Merged at ${hhmm(merged.at)}`, `${hhmm(merged.at)} 已合并`) : others.length ? tx("Nothing needs you", "没有需要你处理的事") : tx("All caught up", "全部处理完了")}</h2>
            <div className="sub">{merged ? tx("Everything is in team memory. New proposals will show up here.", "所有内容都已存入团队记忆。新的方案会出现在这里。") : others.length ? tx(`${[...new Set(others.map((x) => nameOf(S, x.deciderId)))].join(" and ")} still ${others.length === 1 ? "has a call" : "have calls"} to make. You can wrap up once they're done.`, `${[...new Set(others.map((x) => nameOf(S, x.deciderId)))].join("和")}还有事要决定。等他们定完就可以收尾了。`) : tx("Agents keep working. New decisions will show up here and on their thread.", "智能体还在继续工作。新的决策会出现在这里和对应的频道里。")}</div>
            <div className="stats">
              <div><b>{byMe}</b><span>{tx("decided by you", "由你决定")}</span></div>
              <div><b>{approved.length}</b><span>{tx("in team memory", "已存入团队记忆")}</span></div>
              {main.caps.budget ? <div><b>{kmoney(approvedBudget(S, main.id), main.caps.currency)}</b><span>{tx(`of ${kmoney(main.caps.budget, main.caps.currency)} committed`, `已承诺，上限 ${kmoney(main.caps.budget, main.caps.currency)}`)}</span></div> : null}
              {mineLater.length > 0 && <div><b>{mineLater.length}</b><span>{tx("saved for later", "留待稍后")}</span></div>}
            </div>
            {merged
              ? <button className="btn lg ghost" onClick={() => ui.setModal({ type: "export" })}>{tx("Export again", "再次导出")}</button>
              : <button className={`btn lg ${others.length ? "ghost" : ""}`} onClick={() => ui.setModal({ type: "merge", scope: main.id })}>{others.length ? tx("Preview the merge report", "预览合并报告") : tx("Wrap up & merge", "收尾并合并")}</button>}
          </div>
        </div>
        {mineLater.length > 0 && <div className="queue"><span className="lbl">{tx("Saved for later", "留待稍后")} · {mineLater.length}</span>{mineLater.map((x) => row(x, "later"))}</div>}
        {others.length > 0 && <div className="queue"><span className="lbl">{tx("Waiting on teammates", "等队友决定")} · {others.length}</span>{others.map((x) => row(x, "other"))}</div>}
      </>
    );
  }

  return (
    <div className="home" ref={homeRef}>
      <div className="hd">
        <div><h1>{greeting()}{tx(", ", "，")}{me1?.name}</h1><div className="sub">{sub}</div></div>
        <div className="live">{busy.slice(0, 3).map((b) => <span key={b.cid + b.id}>{tx(`${nameOf(S, b.id)} is writing in ${where(S, b.cid)}`, `${nameOf(S, b.id)} 正在 ${where(S, b.cid)} 输入`)} <Typing /></span>)}</div>
      </div>
      {body}
    </div>
  );
}
