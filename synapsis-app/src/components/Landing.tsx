"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { authHeaders, useAccount } from "@/lib/account";
import { AccountBox } from "./app/AccountBox";
import { Logo } from "./app/ui";
import { LangToggle, tx, useLang } from "@/lib/i18n";

export default function Landing() {
  const lang = useLang();
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [hack, setHack] = useState(true);
  const router = useRouter();
  const acct = useAccount();
  const [mine, setMine] = useState<{ slug: string; server_name: string; last_seen: string }[]>([]);
  useEffect(() => {
    if (!acct.email) return;
    (async () => {
      const r = await fetch("/api/me/servers", { headers: await authHeaders(), cache: "no-store" }).then((x) => x.json()).catch(() => null);
      if (r?.servers) setMine(r.servers);
    })();
  }, [acct.email]);
  async function createNew() {
    if (!name.trim()) return setErr(tx("Name your team first.", "先给团队起个名字。"));
    setBusy(true);
    const r = await fetch("/api/servers", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, template: hack ? "build" : "blank" }) }).then((x) => x.json()).catch(() => ({ error: "Could not reach Synapsis." }));
    setBusy(false);
    if (r.error) return setErr(r.error);
    router.push(`/s/${r.slug}`);
  }
  return (
    <div className="center">
      <div className="jc wide">
        <LangToggle />
        <div className="brand"><span className="logo" style={{ margin: 0 }}><Logo /></span>Synapsis</div>
        {lang === "zh" ? <h1>一起思考，<br />一起记住。</h1> : <h1>Fire together.<br />Wire together.</h1>}
        <p>{tx("One live room where your team and its AI agents work side by side. Agents propose, people decide, and every approved decision becomes memory the whole team and every agent share.", "团队和 AI 智能体在同一个实时空间里协作。智能体提方案，人来拍板；每个获批的决策都会成为整个团队和所有智能体共享的记忆。")}</p>
        <div className="feat">
          <div><b>{tx("Split the work", "拆分任务")}</b>{tx("Each sub-thread gets an owner and an agent.", "每个子频道都有一位负责人和一个智能体。")}</div>
          <div><b>{tx("Decide in one place", "集中决策")}</b>{tx("Home shows what needs you, one at a time.", "首页逐一列出需要你决定的事。")}</div>
          <div><b>{tx("Catch conflicts live", "实时发现冲突")}</b>{tx("Over budget or opposite instructions, flagged at once.", "超预算、指令相互矛盾，第一时间标出。")}</div>
          <div><b>{tx("Merge and export", "合并与导出")}</b>{tx("Approved decisions, with who approved them.", "导出获批的决策，并注明由谁批准。")}</div>
        </div>
        <div className="cta">
          <a className="btn lg" href={lang === "zh" ? "/try?lang=zh" : "/try"}>{tx("Try the demo", "试用演示")}</a>
          <Link className="lnk" style={{ textAlign: "center" }} href={lang === "zh" ? "/s/demo-stage-zh" : "/s/demo-stage"}>{tx("or open the shared stage demo", "或打开共享的舞台演示")}</Link>
        </div>
        <div className="or" style={{ display: "flex", alignItems: "center", gap: 10, color: "var(--dim)", fontSize: 12, margin: "22px 0 10px" }}>{tx("or start your own server", "或创建你自己的空间")}</div>
        <div className="rowf">
          <input className="inp" value={name} onChange={(e) => { setName(e.target.value); setErr(""); }} onKeyDown={(e) => e.key === "Enter" && createNew()} placeholder={tx("Team name", "团队名称")} aria-label={tx("Team name", "团队名称")} />
          <button className="btn ghost" disabled={busy} onClick={createNew}>{tx("Create", "创建")}</button>
        </div>
        <label className="mut" style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginTop: 10 }}>
          <input type="checkbox" checked={hack} onChange={(e) => setHack(e.target.checked)} /> {tx("Hackathon team (idea, business model, pitch deck and build)", "黑客松团队（创意、商业模式、路演材料和开发）")}
        </label>
        <div className="err">{err}</div>
        {acct.email && mine.length > 0 && (
          <div className="mine">
            <div className="or" style={{ color: "var(--dim)", fontSize: 12, margin: "22px 0 8px" }}>{tx("your servers", "你的空间")}</div>
            {mine.map((m) => <Link key={m.slug} className="lnk" style={{ display: "block", padding: "4px 0" }} href={`/s/${m.slug}`}>{m.server_name || m.slug}</Link>)}
          </div>
        )}
        <div style={{ marginTop: 22 }}><AccountBox acct={acct} why={tx("Sign in to keep your servers and your seat on any device. Optional: the demo needs no account.", "登录后可在任何设备上保留你的空间和席位。可选：演示无需账号。")} /></div>
      </div>
    </div>
  );
}
