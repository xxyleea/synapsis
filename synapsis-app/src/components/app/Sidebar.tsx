"use client";
import { useRouter } from "next/navigation";
import React, { useEffect, useRef, useState } from "react";
import type { Channel, Thread } from "@/lib/types";
import { STATUS_LABEL, countFor, nameOf, threadStatus, where } from "@/lib/decisions";
import { childrenOf, depthOf, descendants, parentOf } from "@/lib/tree";
import { Avatar, SideIcon, Typing, useUI } from "./ui";
import { tx } from "@/lib/i18n";

const STATUS_ZH: Record<string, string> = { conflict: "有冲突", waiting: "等待决策", working: "工作中", done: "已完成", idle: "空闲" };

export function Sidebar() {
  const ui = useUI();
  const { S, me, items, view } = ui;
  const [menu, setMenu] = useState(false);
  // collapsed chats, kept per server in this browser
  const [shut, setShut] = useState<Set<string>>(() => { try { return new Set(JSON.parse((typeof window !== "undefined" && localStorage.getItem(`synapsis.shut.${S.slug}`)) || "[]")); } catch { return new Set(); } });
  const toggle = (cid: string) => setShut((x) => { const n = new Set(x); if (n.has(cid)) n.delete(cid); else n.add(cid); localStorage.setItem(`synapsis.shut.${S.slug}`, JSON.stringify([...n])); return n; });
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
    ui.toast(tx("Invite link copied. Anyone with it can join.", "邀请链接已复制。拿到链接的人都能加入。"), "info");
    setMenu(false);
  };

  const badge = (cid: string) => {
    // a collapsed chat also counts what's waiting further down
    const ids = shut.has(cid) ? [cid, ...descendants(S, cid).map((d) => d.id)] : [cid];
    const { mine, total } = ids.reduce((a, id) => { const c = countFor(items, id, me); return { mine: a.mine + c.mine, total: a.total + c.total }; }, { mine: 0, total: 0 });
    if (!total) return null;
    return <span className={`badge ${mine ? "" : "later"} ${ui.popCid === cid ? "pop" : ""}`} title={mine ? tx(`${mine} decision${mine > 1 ? "s" : ""} need you`, `${mine} 项决策等你处理`) : tx(`${total} waiting on a teammate or saved for later`, `${total} 项在等队友或已留待稍后`)}>{mine || total}</span>;
  };
  const row = (cid: string, sub: boolean) => {
    const c = S.conts[cid];
    const kids = childrenOf(S, cid).length;
    const depth = sub ? depthOf(S, cid) : 0;
    const b = badge(cid);
    const needsMe = countFor(items, cid, me).mine > 0;
    const typing = (S.typing[cid] || []).length > 0;
    const merged = sub && !!(c as Thread).merged;
    const right = b || (typing ? <span style={{ marginLeft: "auto" }}><Typing /></span> : merged ? <span className="r">{tx("merged", "已合并")}</span> : sub ? <span className="r">{nameOf(S, (c as Thread).ownerId)}</span> : null);
    return (
      <div key={cid} className="trow" style={{ paddingLeft: depth > 1 ? (depth - 1) * 14 : 0 }}>
      {kids > 0 ? <button className={`tw ${shut.has(cid) ? "" : "open"}`} onClick={() => toggle(cid)} aria-label={shut.has(cid) ? `Show ${kids} under ${c.name}` : `Hide what's under ${c.name}`} aria-expanded={!shut.has(cid)}><Chevron /></button> : <span className="tw" />}
      <button className={`it ${sub ? "sub" : ""} ${merged ? "mergedt" : ""} ${view === cid ? "on" : ""} ${needsMe ? "unread" : ""}`} onClick={() => ui.go(cid)} title={c.type === "thread" ? (c as Thread).task : (c as Channel).goal}>
        {!sub && <span className="h">#</span>}
        {sub && merged && <span className="sdot merged" title="merged into the channel" aria-label="merged" />}
        {sub && !merged && (() => { const st = threadStatus(S, items, cid); return <span className={`sdot ${st}`} title={tx(STATUS_LABEL[st], STATUS_ZH[st])} aria-label={STATUS_LABEL[st]} />; })()}
        <span className="nm">{sub ? "↳ " : ""}{c.name}</span>
        {kids > 0 && shut.has(cid) && <span className="kids">+{descendants(S, cid).length}</span>}
        {right}
      </button>
      {sub && !merged && view !== "home" && view !== cid && <button className={`sideb ${ui.side === cid ? "on" : ""}`} onClick={() => ui.openSide(cid)} title={`Open ↳ ${c.name} side by side`} aria-label={`Open ${c.name} side by side`}><SideIcon /></button>}
      </div>
    );
  };
  const mine = Object.values(S.conts).filter((c) => (c.type === "channel" ? c.ownerId === me : c.ownerKind === "person" && c.ownerId === me));
  const people = Object.keys(S.people).length;
  const agents = Object.keys(S.agents).length;

  return (
    <aside className="side">
      <div style={{ position: "relative" }} ref={menuRef}>
        <button className="srvname" onClick={() => setMenu((v) => !v)} aria-haspopup="menu" aria-expanded={menu}>
          <span style={{ minWidth: 0 }}>{S.name}<small>{tx(`${people} ${people === 1 ? "person" : "people"} · ${agents} agent${agents === 1 ? "" : "s"}`, `${people} 人 · ${agents} 个智能体`)}</small></span>
          <span className="cv">▾</span>
        </button>
        {menu && (
          <div className="menu" role="menu" style={{ left: 0, top: 54 }}>
            <button onClick={copyLink}>{tx("Copy invite link", "复制邀请链接")}</button>
            <button onClick={() => { ui.setModal({ type: "settings" }); setMenu(false); }}>{tx("Settings, keys & agents", "设置、密钥和智能体")}</button>
            <hr />
            <button onClick={() => router.push("/")}>{tx("New server", "新建空间")}<small>↗</small></button>
          </div>
        )}
      </div>
      <button className={`it ${view === "home" ? "on" : ""}`} onClick={() => ui.go("home")}><span className="h"><HomeIcon /></span>{tx("Home", "首页")}</button>
      <div className="sec lbl chh">{tx("Channels", "频道")}<button className="addch" onClick={() => ui.setModal({ type: "channel" })} title={tx("New channel", "新建频道")} aria-label="New channel">+</button></div>
      {S.channelOrder.map((cid) => {
        const tree = (id: string, arch = false): React.ReactNode[] => shut.has(id) && !arch ? [] : childrenOf(S, id).filter((t) => arch || !t.merged).flatMap((t) => [row(t.id, true), ...tree(t.id, arch)]);
        return <div key={cid}>{row(cid, false)}{!shut.has(cid) && tree(cid)}</div>;
      })}
      {(() => {
        // merged sub-threads leave the tree and wait here, closed until you open the archive
        const archived = S.threadOrder.map((id) => S.conts[id] as Thread).filter((t) => t?.merged && !(t.parentId && (S.conts[t.parentId] as Thread)?.merged));
        if (!archived.length) return null;
        const open = shut.has("archive");
        const below = (id: string): Thread[] => childrenOf(S, id).flatMap((t) => [t, ...below(t.id)]);
        return (
          <div className="archs">
            <button className={`it archb ${open ? "on2" : ""}`} onClick={() => toggle("archive")} aria-expanded={open} title={open ? "Hide merged sub-threads" : "Show merged sub-threads"}>
              <ArchiveIcon />{tx("Archive", "归档")}<span className="ac">{archived.length}</span><span className={`chev ${open ? "open" : ""}`}>›</span>
            </button>
            {open && (
              <div className="alist">
                {archived.flatMap((t) => [t, ...below(t.id)]).map((t) => (
                  <button key={t.id} className={`ar ${view === t.id ? "on" : ""}`} onClick={() => ui.go(t.id)} title={`Merged into ${where(S, parentOf(S, t.id) || t.channelId)}`}>
                    <span className="nm">{t.name}</span><span className="from">{where(S, parentOf(S, t.id) || t.channelId)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })()}
      <div className="me">
        <Avatar id={me} online />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 13 }}>{S.people[me]?.name}</div>
          <div className="mut" style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{mine.length ? tx(`Owns ${mine.map((c) => (c.type === "thread" ? "↳ " : "#") + c.name).join(", ")}`, `负责 ${mine.map((c) => (c.type === "thread" ? "↳ " : "#") + c.name).join("、")}`) : tx("Member", "成员")}</div>
        </div>
        <button className="gear" title="Settings" aria-label="Settings" onClick={() => ui.setModal({ type: "settings" })}>⚙</button>
      </div>
    </aside>
  );
}

/** The classic archive box. */
const ArchiveIcon = () => (
  <svg className="h" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="1.75" y="2.5" width="12.5" height="3.25" rx="1" /><path d="M3 5.75v6.5a1.25 1.25 0 0 0 1.25 1.25h7.5A1.25 1.25 0 0 0 13 12.25v-6.5M6.5 8.5h3" />
  </svg>
);

function HomeIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
    </svg>
  );
}

function Chevron() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
  );
}
