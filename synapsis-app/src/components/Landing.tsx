"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { authHeaders, useAccount } from "@/lib/account";
import { AccountBox } from "./app/AccountBox";
import { Logo } from "./app/ui";

export default function Landing() {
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
    if (!name.trim()) return setErr("Name your team first.");
    setBusy(true);
    const r = await fetch("/api/servers", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, template: hack ? "build" : "blank" }) }).then((x) => x.json()).catch(() => ({ error: "Could not reach Synapsis." }));
    setBusy(false);
    if (r.error) return setErr(r.error);
    router.push(`/s/${r.slug}`);
  }
  return (
    <div className="center">
      <div className="jc wide">
        <div className="brand"><span className="logo" style={{ margin: 0 }}><Logo /></span>Synapsis</div>
        <h1>Fire together.<br />Wire together.</h1>
        <p>One live room where your team and its AI agents work side by side. Agents propose, people decide, and every approved decision becomes memory the whole team and every agent share.</p>
        <div className="feat">
          <div><b>Split the work</b>Each sub-thread gets an owner and an agent.</div>
          <div><b>Decide in one place</b>Home shows what needs you, one at a time.</div>
          <div><b>Catch conflicts live</b>Over budget or opposite instructions, flagged at once.</div>
          <div><b>Merge and export</b>Approved decisions, with who approved them.</div>
        </div>
        <div className="cta">
          <a className="btn lg" href="/try">Try the demo</a>
          <Link className="lnk" style={{ textAlign: "center" }} href="/s/demo-stage">or open the shared stage demo</Link>
        </div>
        <div className="or" style={{ display: "flex", alignItems: "center", gap: 10, color: "var(--dim)", fontSize: 12, margin: "22px 0 10px" }}>or start your own server</div>
        <div className="rowf">
          <input className="inp" value={name} onChange={(e) => { setName(e.target.value); setErr(""); }} onKeyDown={(e) => e.key === "Enter" && createNew()} placeholder="Team name" aria-label="Team name" />
          <button className="btn ghost" disabled={busy} onClick={createNew}>Create</button>
        </div>
        <label className="mut" style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginTop: 10 }}>
          <input type="checkbox" checked={hack} onChange={(e) => setHack(e.target.checked)} /> Hackathon team (idea, business model, pitch deck and build)
        </label>
        <div className="err">{err}</div>
        {acct.email && mine.length > 0 && (
          <div className="mine">
            <div className="or" style={{ color: "var(--dim)", fontSize: 12, margin: "22px 0 8px" }}>your servers</div>
            {mine.map((m) => <Link key={m.slug} className="lnk" style={{ display: "block", padding: "4px 0" }} href={`/s/${m.slug}`}>{m.server_name || m.slug}</Link>)}
          </div>
        )}
        <div style={{ marginTop: 22 }}><AccountBox acct={acct} why="Sign in to keep your servers and your seat on any device. Optional: the demo needs no account." /></div>
      </div>
    </div>
  );
}
