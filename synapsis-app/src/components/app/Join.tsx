"use client";
import { useState } from "react";
import type { Channel, PublicState } from "@/lib/types";
import { Logo } from "./ui";
import type { Account } from "@/lib/account";
import { AccountBox } from "./AccountBox";

const COLORS = [["#2f272b", "#c9a5ad"], ["#222a2e", "#9db8c2"], ["#29273a", "#b0a7cc"], ["#272c23", "#adbf96"], ["#2f2a23", "#c9b38f"]];

export function Join({ S, onJoin, toast, acct }: { S: PublicState; onJoin: (n: string) => void; toast: { text: string } | null; acct: Account }) {
  const [name, setName] = useState("");
  const ch = S.conts[S.channelOrder[0]] as Channel;
  const ppl = Object.values(S.people).sort((a, b) => a.joinedAt - b.joinedAt);
  return (
    <div className="center">
      <div className="jc">
        <div className="brand"><span className="logo" style={{ margin: 0 }}><Logo /></span>Synapsis</div>
        <h1>Join {S.name}</h1>
        <p>{ch.goal || "A live room where people and AI agents work side by side."}</p>
        {ppl.length > 0 && (
          <>
            <div className="ppl">
              {ppl.map((p, i) => (
                <button key={p.id} onClick={() => onJoin(p.name)}>
                  <span className="av" style={{ background: COLORS[i % 5][0], color: COLORS[i % 5][1] }}>{p.name.charAt(0).toUpperCase()}</span>
                  I&apos;m {p.name}{p.account ? <span className="mut" title="This seat belongs to a signed-in account"> · signed in</span> : null}
                </button>
              ))}
            </div>
            <div className="or">or join as someone new</div>
          </>
        )}
        <div className="rowf" style={{ marginTop: ppl.length ? 0 : 18 }}>
          <input className="inp" autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && name.trim() && onJoin(name)} placeholder="Your name" aria-label="Your name" />
          <button className="btn" disabled={!name.trim()} onClick={() => onJoin(name)}>Join</button>
        </div>
        <div className="err">{toast?.text || ""}</div>
        <AccountBox acct={acct} why="Optional: sign in so your seat and this server follow you to any device. Without it, this browser remembers you." />
      </div>
    </div>
  );
}
