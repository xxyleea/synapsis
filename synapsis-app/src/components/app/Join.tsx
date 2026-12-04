"use client";
import { useState } from "react";
import type { Channel, PublicState } from "@/lib/types";
import { Logo } from "./ui";

const COLORS = [["#3b2a31", "#ffb3c1"], ["#1f3037", "#9fd8ea"], ["#2e2a3d", "#c8b6ff"], ["#2b3324", "#c4e39a"], ["#3a2f22", "#ffd08a"]];

export function Join({ S, onJoin, toast }: { S: PublicState; onJoin: (n: string) => void; toast: { text: string } | null }) {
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
                  I&apos;m {p.name}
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
      </div>
    </div>
  );
}
