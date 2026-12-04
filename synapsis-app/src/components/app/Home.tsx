"use client";
import { useEffect, useRef, useState } from "react";
import type { Channel } from "@/lib/types";
import { approvedBudget, isMine, kmoney, nameOf, threadsOf, titleOf, where, type Item } from "@/lib/decisions";
import { DecisionCard, KindChip, type CardActs } from "./DecisionCard";
import { Typing, hhmm, useUI } from "./ui";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function greeting() {
  const h = new Date().getHours();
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
  const sub = mineOpen.length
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
      <span className="r">{mode === "other" ? `${nameOf(S, x.deciderId)} decides →` : mode === "later" ? "later →" : "open →"}</span>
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
            <span>{where(S, cur.cid)} · {cur.kind === "finding" ? nameOf(S, cur.finding.author) : cur.kind === "clash" ? nameOf(S, cur.card.agent) : cur.kind === "pr" ? nameOf(S, cur.msg.author) : "raised by Synapsis"}</span>
            <button className="lnk x" onClick={() => ui.go(cur.cid)}>Open in {where(S, cur.cid)} ↗</button>
          </div>
          <DecisionCard item={cur} size="big" actRef={actRef} before={before} />
        </div>
        {restOpen.length > 0 && <div className="queue"><span className="lbl">Also waiting · {restOpen.length}</span>{restOpen.map((x) => row(x, "mine"))}</div>}
        {mineLater.filter((x) => x.id !== cur.id).length > 0 && <div className="queue"><span className="lbl">Saved for later · {mineLater.filter((x) => x.id !== cur.id).length}</span>{mineLater.filter((x) => x.id !== cur.id).map((x) => row(x, "later"))}</div>}
        {others.filter((x) => x.id !== cur.id).length > 0 && <div className="queue"><span className="lbl">Waiting on teammates · {others.filter((x) => x.id !== cur.id).length}</span>{others.filter((x) => x.id !== cur.id).map((x) => row(x, "other"))}</div>}
      </>
    );
  } else if (blank) {
    const ch = S.conts[S.channelOrder[0]] as Channel;
    body = (
      <div className="focus">
        <div className="done-v" style={{ paddingTop: 20 }}>
          <h2>Start your first round</h2>
          <div className="sub">Three steps. Everything you approve becomes memory every agent shares.</div>
        </div>
        <div className="start">
          {ch.goal
            ? <div className="s1"><b>1 · Goal is set</b>{ch.goal}</div>
            : <div className="s1"><b>1 · Set the goal</b>In #{ch.name}, type <span className="cmd">/goal</span> what you&apos;re doing · budget HK$50k</div>}
          <div className="s1"><b>2 · Split the work</b>Press Split in the top bar. Each sub-thread gets an owner and an agent.</div>
          <div className="s1"><b>3 · Decide</b>Agents post proposals. They show up here, one at a time.</div>
        </div>
        <div className="fa" style={{ justifyContent: "center" }}><button className="btn lg" onClick={() => ui.go(ch.id)}>Open #{ch.name}</button></div>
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
            <h2>{merged ? `Merged at ${hhmm(merged.at)}` : others.length ? "Nothing needs you" : "All caught up"}</h2>
            <div className="sub">{merged ? "Everything is in team memory. New proposals will show up here." : others.length ? `${[...new Set(others.map((x) => nameOf(S, x.deciderId)))].join(" and ")} still ${others.length === 1 ? "has a call" : "have calls"} to make. You can wrap up once they're done.` : "Agents keep working. New decisions will show up here and on their thread."}</div>
            <div className="stats">
              <div><b>{byMe}</b><span>decided by you</span></div>
              <div><b>{approved.length}</b><span>in team memory</span></div>
              {main.caps.budget ? <div><b>{kmoney(approvedBudget(S, main.id), main.caps.currency)}</b><span>of {kmoney(main.caps.budget, main.caps.currency)} committed</span></div> : null}
              {mineLater.length > 0 && <div><b>{mineLater.length}</b><span>saved for later</span></div>}
            </div>
            {merged
              ? <button className="btn lg ghost" onClick={() => ui.setModal({ type: "export" })}>Export again</button>
              : <button className={`btn lg ${others.length ? "ghost" : ""}`} onClick={() => ui.setModal({ type: "merge", scope: main.id })}>{others.length ? "Preview the merge report" : "Wrap up & merge"}</button>}
          </div>
        </div>
        {mineLater.length > 0 && <div className="queue"><span className="lbl">Saved for later · {mineLater.length}</span>{mineLater.map((x) => row(x, "later"))}</div>}
        {others.length > 0 && <div className="queue"><span className="lbl">Waiting on teammates · {others.length}</span>{others.map((x) => row(x, "other"))}</div>}
      </>
    );
  }

  return (
    <div className="home" ref={homeRef}>
      <div className="hd">
        <div><h1>{greeting()}, {me1?.name}</h1><div className="sub">{sub}</div></div>
        <div className="live">{busy.slice(0, 3).map((b) => <span key={b.cid + b.id}>{nameOf(S, b.id)} is writing in {where(S, b.cid)} <Typing /></span>)}</div>
      </div>
      {body}
    </div>
  );
}
