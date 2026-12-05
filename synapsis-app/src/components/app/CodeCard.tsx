"use client";
import { useState } from "react";
import type { Channel, Msg, PRCard, Thread } from "@/lib/types";
import { nameOf } from "@/lib/decisions";
import { useUI } from "./ui";
import { tx } from "@/lib/i18n";

/** Who approves each half of a Code Agent change: copy and look (channel owner), code (sub-thread owner). */
export function prApprovers(S: ReturnType<typeof useUI>["S"], m: Msg) {
  const t = S.conts[m.cid] as Thread;
  const ch = S.conts[t?.channelId] as Channel;
  return { copy: ch?.ownerId || null, code: t?.ownerKind === "person" ? t.ownerId : ch?.ownerId || null };
}

/**
 * The Code Agent's change, read two ways: the result first (summary, preview, one line of steps)
 * for whoever checks the copy, and the steps opened (files, test run) for whoever reviews the code.
 */
export function CodeCard({ m, card, big, primary, focus }: { m: Msg; card: PRCard; big?: boolean; primary?: boolean; focus?: "copy" | "code" }) {
  const ui = useUI();
  const { S, me } = ui;
  const who = prApprovers(S, m);
  const dev = who.code === me && who.copy !== me;
  const [open, setOpen] = useState(dev);
  const [busy, setBusy] = useState(false);
  const shipped = card.state === "shipped";
  const reads = card.steps.filter((x) => x.op === "read").length + 3;
  const edits = card.steps.filter((x) => x.op === "edit").length;

  async function approve(part: "copy" | "code") {
    if (busy) return;
    setBusy(true);
    const last = card.approvals[part === "copy" ? "code" : "copy"];
    await ui.decide("approvePR", { msg: m.id, part }, {
      cid: m.cid,
      win: !!last,
      msg: last ? tx(`PR #${card.pr} shipped. It's in team memory.`, `PR #${card.pr} 已上线，已存入团队记忆。`) : tx(`${part === "copy" ? "Copy and look" : "Code"} approved. Waiting on ${nameOf(S, part === "copy" ? who.code : who.copy)}.`, `${part === "copy" ? "文案和外观" : "代码"}已批准。等待 ${nameOf(S, part === "copy" ? who.code : who.copy)}。`),
    });
    setBusy(false);
  }

  const gate = (part: "copy" | "code", label: string) => {
    const a = card.approvals[part];
    if (a) return <span key={part} className="okp">✓ {label} · {nameOf(S, a.by)}</span>;
    const mine = !who[part] || who[part] === me;
    if (mine && !shipped) return <button key={part} className={`btn ${big ? "lg" : "sm"} ${primary || focus === part || big ? "" : "ghost"}`} disabled={busy} onClick={() => approve(part)}>{tx(`Approve ${label.toLowerCase()}`, `批准${label}`)}</button>;
    return <span key={part} className="waitp">{part === "code" ? "‹/›" : "◐"} {label} · {nameOf(S, who[part])}</span>;
  };
  const order: ("copy" | "code")[] = dev ? ["code", "copy"] : ["copy", "code"];

  return (
    <div className={`ic code ${big ? "big" : ""} ${primary && !shipped ? "need" : ""}`}>
      <div className="prh"><span className="mono">PR #{card.pr}</span><b>{card.title}</b>{card.fixture !== false && <span className="chip" title="Scripted for the demo: no code runs">{tx("demo", "演示")}</span>}{shipped && <span className="chip ok">{tx("merged", "已合并")}</span>}</div>
      <button className="steps" onClick={() => setOpen((x) => !x)} aria-expanded={open}>
        <span>{open ? "▾" : "▸"} {tx(`Read ${reads} files · edited ${edits} · ran tests`, `读取 ${reads} 个文件 · 修改 ${edits} 个 · 运行测试`)}</span><span className="pass">{tx("passed", "通过")}</span>
      </button>
      {open && (
        <div className="stepsx mono">
          {card.steps.map((x, i) => (
            <div key={i}><span className="op">{x.op}</span>{x.file}{x.add ? <span className="add"> +{x.add}</span> : null}{x.del ? <span className="del"> −{x.del}</span> : null}</div>
          ))}
          <div className="term">$ npm test<br /><span className="add">✓ {card.test}</span></div>
        </div>
      )}
      {!dev || !open ? (
        <div className="prev">
          <div className="bar">{tx("Preview", "预览")} · {card.steps.some((x) => x.file === "app/page.tsx") ? tx("landing page", "落地页") : tx("signup page", "注册页")}</div>
          <div className="in"><div className="t1">{card.preview.title}</div><div className="t2">{card.preview.sub}</div><span className="cta">{card.preview.cta}</span></div>
        </div>
      ) : null}
      <div className="acts">{order.map((p) => gate(p, p === "copy" ? tx("Copy & look", "文案和外观") : tx("Code", "代码")))}</div>
    </div>
  );
}
