"use client";
// One approval, every agent updates: shows which agents are rewriting their work because of a decision.
import { useEffect, useState } from "react";
import type { Channel, Finding, Thread } from "@/lib/types";
import { kmoney, nameOf } from "@/lib/decisions";
import { Avatar, Typing, useUI } from "./ui";
import { tx } from "@/lib/i18n";

const SHOW_MS = 22_000;
const shortOf = (d: Finding) => { const t = d.picked || (d.chosen ? d.text.replace(/^.*?[:：]\s*/, "") : d.text); return t.length > 80 ? t.slice(0, 78).replace(/\s+\S*$/, "") + "…" : t; };

export function Ripple() {
  const { S, go } = useUI();
  const [gone, setGone] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 5000); return () => window.clearInterval(t); }, []);
  const d = Object.values(S.findings)
    .filter((f): f is Finding & { ripple: NonNullable<Finding["ripple"]> } => !!f.ripple && f.ripple.rows.length > 0)
    .sort((a, b) => b.ripple.at - a.ripple.at)[0];
  if (!d || d.id === gone) return null;
  const working = d.ripple.rows.some((r) => r.state === "revising");
  if (!working && now - d.ripple.at > SHOW_MS) return null;
  const updated = d.ripple.rows.filter((r) => r.state === "updated").length;
  if (!working && !updated) return null; // nobody had anything to change: say nothing
  const short = shortOf(d);
  const ch = S.conts[d.channelId] as Channel | undefined;
  const cap = ch?.caps.budget;
  const planned = Object.values(S.findings).filter((f) => f.channelId === d.channelId && f.tag === "budget" && ["approved", "draft", "skipped"].includes(f.status)).reduce((a, f) => a + (f.amount || 0), 0);
  const touchedBudget = d.ripple.rows.some((r) => r.fids.some((id) => S.findings[id]?.tag === "budget"));
  return (
    <aside className="ripple" role="status" aria-live="polite">
      <div className="rh">
        <div>
          <div className="rt">{tx(`${working ? `${d.ripple.rows.length} agents are updating` : `${updated} agent${updated === 1 ? "" : "s"} updated`} because of one approval`, `一项批准，${working ? `${d.ripple.rows.length} 个智能体正在更新` : `${updated} 个智能体已更新`}`)}</div>
          <div className="rs">“{short}” · {tx(`approved by ${nameOf(S, d.ripple.by)}`, `${nameOf(S, d.ripple.by)} 批准`)}</div>
        </div>
        <button className="tbtn icon" aria-label="Close" onClick={() => setGone(d.id)}>×</button>
      </div>
      {d.ripple.rows.map((r) => {
        const f = r.fids.map((id) => S.findings[id]).find(Boolean);
        const t = S.conts[r.tid] as Thread | undefined;
        return (
          <button key={r.aid} className={`rr ${r.state}`} onClick={() => go(r.tid)}>
            <Avatar id={r.aid} size="sm" />
            <div className="rb">
              <div className="rn">{nameOf(S, r.aid)} <span>↳ {t?.name}</span></div>
              <div className="rx">{r.state === "revising" ? <>{tx("rewriting to match", "正在据此改写")} <Typing /></> : r.state === "unchanged" ? tx("nothing to change", "无需修改") : f?.text}</div>
            </div>
            <span className="rk">{r.state === "updated" ? tx("Updated", "已更新") : r.state === "revising" ? "" : "—"}</span>
          </button>
        );
      })}
      {!working && cap && touchedBudget ? <div className="rf">{tx("Plans now total ", "方案合计 ")}<b>{kmoney(planned, ch!.caps.currency)}</b>{tx(` of ${kmoney(cap, ch!.caps.currency)}`, `，预算 ${kmoney(cap, ch!.caps.currency)}`)}{planned <= cap && Object.values(S.conflicts).some((c) => c.channelId === d.channelId && c.kind === "budget" && c.state === "resolved") ? tx(". The budget conflict cleared itself.", "。预算冲突已自动消除。") : tx(".", "。")}</div> : null}
    </aside>
  );
}

/** "per Lia's decision" line on a card an agent rewrote because of an approval. */
export function BecauseLine({ f, big }: { f: Finding; big?: boolean }) {
  const { S } = useUI();
  const d = f.because ? S.findings[f.because] : null;
  if (!d) return null;
  return <div className={big ? "sg because" : "s because"}>{tx(`Updated for “${shortOf(d)}”, approved by ${nameOf(S, d.decidedBy)}`, `已按“${shortOf(d)}”更新，${nameOf(S, d.decidedBy)} 批准`)}</div>;
}
