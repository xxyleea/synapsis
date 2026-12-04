"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Channel, Thread } from "@/lib/types";
import { STATUS_LABEL, countFor, nameOf, threadStatus, threadsOf } from "@/lib/decisions";
import { Avatar, Typing, useUI } from "./ui";

export function Sidebar() {
  const ui = useUI();
  const { S, me, items, view } = ui;
  const [menu, setMenu] = useState(false);
  const router = useRouter();
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [menu]);

  const copyLink = () => {
    navigator.clipboard?.writeText(`${window.location.origin}/s/${S.slug}`);
    ui.toast("Invite link copied. Anyone with it can join.", "info");
    setMenu(false);
  };

  const badge = (cid: string) => {
    const { mine, total } = countFor(items, cid, me);
    if (!total) return null;
    return <span className={`badge ${mine ? "" : "later"} ${ui.popCid === cid ? "pop" : ""}`} title={mine ? `${mine} decision${mine > 1 ? "s" : ""} need you` : `${total} waiting on a teammate or saved for later`}>{mine || total}</span>;
  };
  const row = (cid: string, sub: boolean) => {
    const c = S.conts[cid];
    const b = badge(cid);
    const needsMe = countFor(items, cid, me).mine > 0;
    const typing = (S.typing[cid] || []).length > 0;
    const right = b || (typing ? <span style={{ marginLeft: "auto" }}><Typing /></span> : sub ? <span className="r">{nameOf(S, (c as Thread).ownerId)}</span> : null);
    return (
      <button key={cid} className={`it ${sub ? "sub" : ""} ${view === cid ? "on" : ""} ${needsMe ? "unread" : ""}`} onClick={() => ui.go(cid)} title={c.type === "thread" ? (c as Thread).task : (c as Channel).goal}>
        {!sub && <span className="h">#</span>}
        {sub && (() => { const st = threadStatus(S, items, cid); return <span className={`sdot ${st}`} title={STATUS_LABEL[st]} aria-label={STATUS_LABEL[st]} />; })()}
        <span className="nm">{sub ? "↳ " : ""}{c.name}</span>
        {right}
      </button>
    );
  };
  const mine = Object.values(S.conts).filter((c) => (c.type === "channel" ? c.ownerId === me : c.ownerKind === "person" && c.ownerId === me));
  const people = Object.keys(S.people).length;
  const agents = Object.keys(S.agents).length;

  return (
    <aside className="side">
      <div style={{ position: "relative" }} ref={menuRef}>
        <button className="srvname" onClick={() => setMenu((v) => !v)} aria-haspopup="menu" aria-expanded={menu}>
          <span style={{ minWidth: 0 }}>{S.name}<small>{people} {people === 1 ? "person" : "people"} · {agents} agent{agents === 1 ? "" : "s"}</small></span>
          <span className="cv">▾</span>
        </button>
        {menu && (
          <div className="menu" role="menu" style={{ left: 0, top: 54 }}>
            <button onClick={copyLink}>Copy invite link</button>
            <button onClick={() => { ui.setModal({ type: "settings" }); setMenu(false); }}>Settings, keys &amp; agents</button>
            <hr />
            <button onClick={() => router.push("/")}>New server<small>↗</small></button>
          </div>
        )}
      </div>
      <button className={`it ${view === "home" ? "on" : ""}`} onClick={() => ui.go("home")}><span className="h">⌂</span>Home</button>
      <div className="sec lbl">Channels</div>
      {S.channelOrder.map((cid) => (
        <div key={cid}>
          {row(cid, false)}
          {threadsOf(S, cid).map((t) => row(t.id, true))}
        </div>
      ))}
      <div className="me">
        <Avatar id={me} online />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 13 }}>{S.people[me]?.name}</div>
          <div className="mut" style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{mine.length ? `Owns ${mine.map((c) => (c.type === "thread" ? "↳ " : "#") + c.name).join(", ")}` : "Member"}</div>
        </div>
        <button className="gear" title="Settings" aria-label="Settings" onClick={() => ui.setModal({ type: "settings" })}>⚙</button>
      </div>
    </aside>
  );
}
