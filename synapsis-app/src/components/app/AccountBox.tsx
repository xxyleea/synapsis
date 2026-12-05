"use client";
import { useState } from "react";
import type { Account } from "@/lib/account";

/** Sign in with an email link so a seat and its servers follow you to any device. Hidden in local mode. */
export function AccountBox({ acct, why }: { acct: Account; why: string }) {
  const [addr, setAddr] = useState("");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (!acct.enabled || !acct.ready) return null;
  if (acct.email)
    return (
      <div className="acct">
        Signed in as <b>{acct.email}</b> · <button className="lnk" onClick={() => acct.signOut()}>Sign out</button>
      </div>
    );
  if (sent)
    return <div className="acct">Check <b>{addr}</b> for a sign-in link. Open it on this device to come back here signed in.</div>;
  async function send() {
    if (!/^\S+@\S+\.\S+$/.test(addr.trim())) return setErr("Enter an email address.");
    setBusy(true);
    const e = await acct.signIn(addr);
    setBusy(false);
    if (e) return setErr(e);
    setSent(true);
  }
  return (
    <div className="acct">
      <div className="mut" style={{ marginBottom: 8 }}>{why}</div>
      <div className="rowf">
        <input className="inp" type="email" value={addr} onChange={(e) => { setAddr(e.target.value); setErr(""); }} onKeyDown={(e) => e.key === "Enter" && send()} placeholder="you@team.com" aria-label="Email" />
        <button className="btn ghost" disabled={busy} onClick={send}>Email me a link</button>
      </div>
      {err && <div className="err">{err}</div>}
    </div>
  );
}
