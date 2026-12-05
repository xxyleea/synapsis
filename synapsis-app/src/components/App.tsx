"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { authHeaders, browserSb, useAccount } from "@/lib/account";
import type { Channel, PublicState } from "@/lib/types";
import { kmoney, nameOf, pendingItems, where } from "@/lib/decisions";
import { Chat } from "./app/Chat";
import { Home } from "./app/Home";
import { Join } from "./app/Join";
import { Modals } from "./app/Modals";
import { Ripple } from "./app/Ripple";
import { isMine } from "@/lib/decisions";
import { parentOf } from "@/lib/tree";
import { HelpButton, HelpPanel } from "./app/Help";
import { RightPanel } from "./app/RightPanel";
import { Sidebar } from "./app/Sidebar";
import { SideResize } from "./app/SideResize";
import { TopBar } from "./app/TopBar";
import { useLang, tx } from "@/lib/i18n";
import { Logo, UICtx, type Modal, type Tab, type ToastKind, type UI } from "./app/ui";

type ToastT = { id: number; text: string; kind: ToastKind };

function burst(x: number, y: number, n: number) {
  const cols = ["#d98a62", "#dadade", "#8a8a92", "#d98a62"];
  for (let i = 0; i < n; i++) {
    const s = document.createElement("i");
    s.className = "spark";
    const a = Math.random() * Math.PI * 2;
    const d = 30 + Math.random() * 50;
    s.style.cssText = `left:${x}px;top:${y}px;background:${cols[i % 4]};--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d}px`;
    document.body.appendChild(s);
    window.setTimeout(() => s.remove(), 900);
  }
}

function Toast({ t }: { t: ToastT }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (t.kind !== "ok" || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    burst(r.left + 22, r.top + 18, 10);
  }, [t]);
  return (
    <div ref={ref} className={`toast ${t.kind === "ok" ? "" : t.kind}`} role="status">
      <span className="ic2">{t.kind === "ok" ? "✓" : t.kind === "err" ? "!" : "i"}</span><span>{t.text}</span>
    </div>
  );
}

/** On phones Help is a tab page: going anywhere else (a chat, a list) hides it. */
const phone = () => typeof window !== "undefined" && window.matchMedia("(max-width:760px)").matches;

export default function App({ slug }: { slug: string }) {
  const [S, setS] = useState<PublicState | null>(null);
  useLang(S?.lang);
  const [me, setMe] = useState<string | null>(null);
  const acct = useAccount();
  const [loadErr, setLoadErr] = useState("");
  const [view, setView] = useState("home");
  const [modal, setModal] = useState<Modal>(null);
  const [toastT, setToastT] = useState<ToastT | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const [sideRaw, setSide] = useState<string | null>(null);
  // First visit to a server: open the guide once (localStorage is only readable after mount).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (!S?.slug || !me) return; const k = `synapsis.helpseen.${S.slug}`; if (!localStorage.getItem(k)) { localStorage.setItem(k, "1"); if (!window.matchMedia("(max-width:760px)").matches) setHelp(true); } }, [S?.slug, me]);
  const [sel, setSelMap] = useState<Record<string, number>>({});
  const [pick, setPick] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("members");
  const [showSide, setShowSide] = useState(false);
  const [showRight, setShowRight] = useState(false);
  const [popCid, setPopCid] = useState<string | null>(null);
  const [memBump, setMemBump] = useState(false);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const meRef = useRef<string | null>(null);
  const sRef = useRef<PublicState | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  useEffect(() => { meRef.current = me; }, [me]);

  const toast = useCallback((text: string, kind: ToastKind = "ok") => {
    setToastT({ id: Date.now(), text, kind });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastT(null), kind === "err" ? 4500 : 3400);
  }, []);

  // ---------------------------------------------------------------- load + live updates
  const refresh = useCallback(async (): Promise<PublicState | null> => {
    try {
      const r = await fetch(`/api/s/${slug}/state${meRef.current ? `?me=${encodeURIComponent(meRef.current)}` : ""}`, { cache: "no-store" });
      const j = await r.json();
      if (j.error) { setLoadErr(j.error); return null; }
      const next = sRef.current && sRef.current.version > j.version ? sRef.current : (j as PublicState);
      sRef.current = next;
      setS(next);
      setLoadErr("");
      return next;
    } catch {
      setLoadErr(tx("Can't reach the Synapsis server. Retrying…", "连不上 Synapsis 服务器，正在重试…"));
      return null;
    }
  }, [slug]);

  useEffect(() => {
    const saved = localStorage.getItem(`synapsis.me.${slug}`);
    const h = decodeURIComponent(window.location.hash.slice(1));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the browser on mount
    setMe(saved);
    meRef.current = saved;
    if (h) setView(h);
    refresh();
  }, [slug, refresh]);

  const storage = S?.mode.storage;
  useEffect(() => {
    if (!storage) return;
    let timer: number | undefined;
    const soon = () => { window.clearTimeout(timer); timer = window.setTimeout(refresh, 60); };
    const poll = window.setInterval(refresh, 20000);
    const sb = browserSb();
    if (storage === "supabase" && sb) {
      const ch = sb.channel(`synapsis:${slug}`).on("broadcast", { event: "changed" }, soon).subscribe();
      return () => { window.clearInterval(poll); sb.removeChannel(ch); };
    }
    const es = new EventSource(`/api/s/${slug}/events`);
    es.onmessage = soon;
    return () => { window.clearInterval(poll); es.close(); };
  }, [storage, slug, refresh]);

  // ---------------------------------------------------------------- notice what changed (re-plans, new decisions)
  const seen = useRef<{ findings: Set<string>; approved: Set<string> } | null>(null);
  useEffect(() => {
    if (!S) return;
    const ids = Object.keys(S.findings);
    const approved = Object.values(S.findings).filter((f) => f.status === "approved").map((f) => f.id);
    if (!seen.current) { seen.current = { findings: new Set(ids), approved: new Set(approved) }; return; }
    const prev = seen.current;
    const newF = ids.filter((id) => !prev.findings.has(id)).map((id) => S.findings[id]);
    const newA = approved.filter((id) => !prev.approved.has(id));
    seen.current = { findings: new Set(ids), approved: new Set(approved) };
    for (const f of newF) {
      const replanned = S.agents[f.author] && Object.values(S.findings).some((o) => o.author === f.author && o.id !== f.id && o.tag === f.tag && /re-planning|over budget|重新规划|超出预算/.test(o.reason || ""));
      if (replanned && f.status === "draft") {
        const cur = (S.conts[f.channelId] as Channel)?.caps.currency;
        toast(tx(`${nameOf(S, f.author)} re-planned in ${where(S, f.tid)}${f.amount ? `: ${kmoney(f.amount, cur)}` : ""}`, `${nameOf(S, f.author)} 在 ${where(S, f.tid)} 重新规划了${f.amount ? `：${kmoney(f.amount, cur)}` : ""}`), "info");
      }
    }
    if (newA.length) {
      setFresh(new Set(newA));
      const t = window.setTimeout(() => setFresh(new Set()), 1800);
      return () => window.clearTimeout(t);
    }
  }, [S, toast]);

  // ---------------------------------------------------------------- actions
  const api = useCallback(async (type: string, payload: Record<string, unknown> = {}) => {
    const r: Record<string, unknown> = await fetch(`/api/s/${slug}/action`, { method: "POST", headers: { "content-type": "application/json", ...(await authHeaders()) }, body: JSON.stringify({ me: meRef.current, type, ...payload }) })
      .then((x) => x.json())
      .catch(() => ({ error: "Could not reach the Synapsis server." }));
    if (r.error) toast(String(r.error), "err");
    if (r.openMerge) setModal({ type: "merge", scope: String(r.openMerge) });
    if (r.openExport) setModal({ type: "export" });
    await refresh();
    return r;
  }, [slug, toast, refresh]);

  const decide = useCallback<UI["decide"]>(async (type, payload, opts = {}) => {
    const r = await api(type, payload);
    if (r.error) return false;
    if (opts.cid) { setPopCid(opts.cid); window.setTimeout(() => setPopCid(null), 260); }
    if (opts.win) {
      const n = Object.values(sRef.current?.findings || {}).filter((f) => f.status === "approved").length;
      toast(opts.msg || tx(`Saved to team memory · ${n} decision${n === 1 ? "" : "s"}`, `已存入团队记忆 · 共 ${n} 项决策`));
      setMemBump(true);
      window.setTimeout(() => setMemBump(false), 600);
    } else if (opts.msg) toast(opts.msg, "info");
    return true;
  }, [api, toast]);

  const go = useCallback((v: string) => {
    setView(v);
    setPick(null);
    setShowSide(false);
    if (phone()) setHelp(false);
    window.history.replaceState(null, "", v === "home" ? window.location.pathname + window.location.search : `#${encodeURIComponent(v)}`);
  }, []);

  // Open a chat side by side with the main one. From Home or from itself, the main pane shows its parent.
  const openSide = useCallback((cid: string) => {
    if (!S) return;
    if (view === "home" || view === cid) { const p = parentOf(S, cid); if (!p) return; go(p); }
    setSide(cid);
  }, [S, view, go]);
  const closeSide = useCallback(() => setSide(null), []);

  const gotoMsg = useCallback((cid: string, mid: string) => {
    setModal(null);
    go(cid);
    setFlash(mid);
    window.setTimeout(() => document.querySelector(`[data-mid="${mid}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 90);
    window.setTimeout(() => setFlash(null), 1900);
  }, [go]);

  async function joinAs(name: string, quiet = false) {
    const r = await fetch(`/api/s/${slug}/join`, { method: "POST", headers: { "content-type": "application/json", ...(await authHeaders()) }, body: JSON.stringify({ name }) }).then((x) => x.json()).catch(() => ({ error: "Could not reach Synapsis." }));
    if (r.error) return quiet ? undefined : toast(r.error, "err");
    localStorage.setItem(`synapsis.me.${slug}`, r.id);
    meRef.current = r.id;
    setMe(r.id);
    refresh();
  }

  // Signed in and not seated on this browser yet: take your seat if your account already has one here.
  const autoJoined = useRef<string | null>(null);
  useEffect(() => {
    if (!S || !acct.email || autoJoined.current === acct.email) return;
    if (me && S.people[me]) return;
    autoJoined.current = acct.email;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one sign-in check per account, not a render loop
    joinAs("", true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- joinAs only reads stable refs
  }, [S, acct.email, me]);

  const items = useMemo(() => (S ? pendingItems(S) : []), [S]);
  const setSel = useCallback((id: string, i: number) => setSelMap((m) => ({ ...m, [id]: i })), []);

  if (!S) return <div className="center"><div className="jc"><div className="brand"><span className="logo" style={{ margin: 0 }}><Logo /></span>Synapsis</div><p style={{ marginTop: 14 }}>{loadErr || tx("Loading…", "加载中…")}</p></div></div>;
  if (!me || !S.people[me]) return <Join S={S} onJoin={joinAs} toast={toastT} acct={acct} />;

  const v = view === "home" || S.conts[view] ? view : "home";
  const side = sideRaw && sideRaw !== v && v !== "home" && S.conts[sideRaw] && !(S.conts[sideRaw] as { merged?: unknown }).merged ? sideRaw : null;
  const ui: UI = {
    S, me, items, view: v, go, gotoMsg, side, openSide, closeSide, api, decide, setModal, toast, burst, flash, sel, setSel, pick, setPick, tab, setTab,
    freshDecisions: fresh, popCid, memBump,
  };

  return (
    <UICtx.Provider value={ui}>
      <div className={`app ${showSide ? "showside" : ""} ${showRight ? "showright" : ""} ${v === "home" ? "athome" : "inchat"}`}>
        <nav className="rail">
          <div className="logo" title="Synapsis"><Logo /></div>
          <a className="srv on" title={S.name} href={`/s/${S.slug}`}>{S.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}</a>
          <Link className="srv" title="New server" href="/">+</Link>
        </nav>
        <Sidebar />
        <SideResize />
        <main>
          <TopBar onSide={() => setShowSide((x) => !x)} onPanel={() => setShowRight((x) => !x)} />
          {v === "home" ? <Home /> : side ? (
            <div className="splitv">
              <section className="pane"><Chat key={v} cid={v} /></section>
              <section className="pane">
                <div className="paneh">
                  <span className="pn">{S.conts[side].type === "channel" ? "#" : "↳ "}{S.conts[side].name}</span>
                  <button className="lnk" onClick={() => { const s2 = side; setSide(v); go(s2); }} title={tx("Swap the two chats", "交换两个聊天")}>{tx("Swap", "交换")}</button>
                  <button className="tbtn icon" onClick={closeSide} aria-label="Close side by side view">×</button>
                </div>
                <Chat key={side} cid={side} />
              </section>
            </div>
          ) : <Chat key={v} cid={v} />}
        </main>
        <RightPanel onClose={() => setShowRight(false)} />
        <div className="scrim" onClick={() => { setShowSide(false); setShowRight(false); }} />
      </div>
      <Ripple />
      <Modals modal={modal} />
      {help ? <HelpPanel onClose={() => setHelp(false)} /> : <HelpButton onOpen={() => setHelp(true)} />}
      {/* Phones: a tab bar on the top-level screens, like Slack and Discord. Inside a chat it hides and the header has a back button. */}
      {(v === "home" || showSide || showRight || help) && (
        <nav className="mtabs" aria-label="Sections">
          <button className={v === "home" && !showSide && !showRight && !help ? "on" : ""} onClick={() => { setHelp(false); setShowSide(false); setShowRight(false); go("home"); }}>
            <svg viewBox="0 0 24 24" aria-hidden><path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z" /></svg>{tx("Home", "首页")}
            {items.filter((i) => isMine(i, me) && !i.later).length > 0 && <i>{items.filter((i) => isMine(i, me) && !i.later).length}</i>}
          </button>
          <button className={showSide && !help ? "on" : ""} onClick={() => { setHelp(false); setShowRight(false); setShowSide(true); }}>
            <svg viewBox="0 0 24 24" aria-hidden><path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4 3v-3H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" /></svg>{tx("Chats", "聊天")}
          </button>
          <button className={showRight && !help ? "on" : ""} onClick={() => { setHelp(false); setShowSide(false); setShowRight(true); }}>
            <svg viewBox="0 0 24 24" aria-hidden><circle cx="9" cy="9" r="3.2" /><path d="M3.5 19c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6" /><circle cx="17" cy="9.5" r="2.4" /><path d="M16 14.6c2.3.1 3.9 1.5 4.5 4.4" /></svg>{tx("Team", "团队")}
          </button>
          <button className={help ? "on" : ""} onClick={() => setHelp(true)}>
            <svg viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="8.5" /><path d="M9.6 9.6a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.4" /><circle cx="12" cy="16.9" r=".4" /></svg>{tx("Help", "帮助")}
          </button>
        </nav>
      )}
      {toastT && <Toast key={toastT.id} t={toastT} />}
    </UICtx.Provider>
  );
}
