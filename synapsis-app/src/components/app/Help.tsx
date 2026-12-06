"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useUI, type UI } from "./ui";

/** One feature to try: what it does, the steps, and an optional jump to the right place. */
interface Guide {
  id: string;
  title: string;
  what: string;
  steps: string[];
  go?: (ui: UI) => void;
  goLabel?: string;
}

const firstChannel = (ui: UI) => ui.S.channelOrder.map((id) => ui.S.conts[id]).find((c) => c && c.type === "channel" && c.goal) || ui.S.conts[ui.S.channelOrder[0]];
const firstThread = (ui: UI) => ui.S.threadOrder.map((id) => ui.S.conts[id]).find((t) => t && t.type === "thread" && !(t as { merged?: unknown }).merged);

const GUIDES: Guide[] = [
  {
    id: "ripple", title: "Approve once, watch every agent update",
    what: "One decision reaches every agent in the room. Each rewrites its own work to match, and says whose approval it followed.",
    steps: ["On Home, the Growth Agent asks which campus to launch at first.", "Pick “HKU first”.", "Growth, Pricing and the Code Agent each rewrite their drafts within seconds. Nobody copied anything, and the budget conflict clears itself."],
    go: (ui) => ui.go("home"), goLabel: "Go to Home",
  },
  {
    id: "invite", title: "Invite a teammate",
    what: "Everyone in the server sees the same chats, agents and decisions, live.",
    steps: ["Open the team menu (the server name, top left) → Copy invite link.", "Open the link in a private window and join under another name.", "Keep both windows side by side for the rest of the tour."],
  },
  {
    id: "channel", title: "Create a channel with a goal and a budget",
    what: "A channel holds one goal. Agents read the goal and the budget and work towards them.",
    steps: ["Click + next to Channels.", "Name it, for example hackathon.", "Goal: Win the 48h hackathon: idea, business model, pitch deck and demo · budget HK$5k"],
    go: (ui) => ui.setModal({ type: "channel" }), goLabel: "New channel",
  },
  {
    id: "split", title: "Split the work into sub-threads",
    what: "Each sub-thread gets an owner and its own AI agent. The agent posts proposals; the owner decides.",
    steps: ["Open your channel and click Split in the top bar.", "Keep the suggested rows or write your own (name, what the agent works on, owner).", "Click Create. The sub-threads start empty: open one and type what you want; its agent answers (no @ needed) and drafts cards for the owner."],
    go: (ui) => { const c = firstChannel(ui); if (c) { ui.go(c.id); ui.setModal({ type: "split", cid: c.id }); } }, goLabel: "Split a channel",
  },
  {
    id: "budget", title: "Catch a budget conflict",
    what: "When two sub-threads together spend more than the budget, Synapsis flags it at once and the channel owner picks.",
    steps: ["Give two sub-threads work that costs money, e.g. in business-model: Spend HK$3,000 on a landing page and ads; in pitch-deck: Hire a designer for the deck, HK$2,800.", "A Budget conflict card appears in the channel and on Home.", "As the channel owner, keep one. The other agent re-plans to fit what's left. Teammates can see it but can't decide it."],
    go: (ui) => ui.go("home"), goLabel: "Go to Home",
  },
  {
    id: "code", title: "Have the Code Agent build a prototype",
    what: "Tell the build agent what to build and it opens a pull request: a preview for the copy, the steps and tests for the code.",
    steps: ["In a hackathon team, type in any chat: @Code build a prototype of our waitlist landing page.", "Open ↳ build: PR #7 appears. Click the steps line to see the files and the test run.", "Type @Code make the headline say \"Your words here\": the preview updates.", "The channel owner approves copy & look; the build owner approves the code. Then it merges."],
  },
  {
    id: "home", title: "Decide one thing at a time on Home",
    what: "Home shows the decisions waiting on you, biggest first, with what the AI suggests (keep or reject) and why.",
    steps: ["Click Home in the sidebar.", "Enter approves, Edit changes the wording, Reject drops it, L saves it for later.", "Approved decisions become memory that every agent reads."],
    go: (ui) => ui.go("home"), goLabel: "Go to Home",
  },
  {
    id: "steer", title: "Talk to agents, here or from anywhere",
    what: "In a sub-thread, just type: its agent answers. From any other chat, @ an agent by name to steer it. It answers from approved decisions and revises its cards.",
    steps: ["Open a sub-thread.", "Type an instruction, e.g. Pitch three ideas that stop decisions getting lost between Discord, Docs and ChatGPT. From another chat, start it with @Ideation.", "Its new proposal replaces the old draft."],
    go: (ui) => { const t = firstThread(ui); if (t) ui.go(t.id); }, goLabel: "Open a sub-thread",
  },
  {
    id: "sideview", title: "Watch two chats side by side",
    what: "Keep the channel open while you work in a sub-thread, or watch two sub-threads at once.",
    steps: ["Open a sub-thread and click Side by side in the top bar: its parent opens on the left.", "Or hover any sub-thread in the sidebar and click the split icon on the right.", "Swap flips the two; × closes the second chat."],
    go: (ui) => { const t = firstThread(ui); if (t) ui.openSide(t.id); }, goLabel: "Open side by side",
  },
  {
    id: "joins", title: "Let an agent join in",
    what: "An agent always answers in its own sub-thread. Switch it to Joins in and it also answers in the channel above, no @ needed.",
    steps: ["Right panel → Members.", "Flip the switch next to an agent to Joins in.", "Send a message in the channel without @: it answers there."],
    go: (ui) => ui.setTab("members"), goLabel: "Open Members",
  },
  {
    id: "clash", title: "Catch opposite instructions",
    what: "If two people tell the same agent opposite things, it stops and asks the owner which to follow.",
    steps: ["Window 1, in a build sub-thread: @Code use Supabase for storage", "Window 2: @Code use Postgres on Render for storage", "The agent pauses and shows both. The sub-thread owner picks one."],
  },
  {
    id: "nested", title: "Nest sub-threads and scope memory",
    what: "Sub-threads can split again. A child reads its parents' decisions; siblings don't read each other's.",
    steps: ["Open a sub-thread and click Split, for example frontend and backend.", "Right panel → Memory shows what this chat reads. Switch a parent off to hide it.", "Add a file For this chat and below: only this branch's agents read it."],
    go: (ui) => ui.setTab("memory"), goLabel: "Open Memory",
  },
  {
    id: "profiles", title: "Profiles for people and agents",
    what: "Click anyone in Members to see their full role, what they own, their agents and what they approved.",
    steps: ["Right panel → Members.", "Click a person or an agent."],
    go: (ui) => ui.setTab("members"), goLabel: "Open Members",
  },
  {
    id: "merge", title: "Merge a sub-thread back",
    what: "Like folding a side chat back into the main one: the sub-thread's agent writes a handoff (decisions, reasons, what's open) into the parent and its memory, and the sub-thread moves to the Archive.",
    steps: ["Open a finished sub-thread → Merge.", "Review kept, still open and not kept, then Merge into its parent.", "The agent posts a Handoff in the parent; it's saved to the parent's Memory so its agents keep the context.", "Find it later under Archive at the bottom of the sidebar."],
  },
  {
    id: "export", title: "Export the plan",
    what: "Every approved decision, with who approved it, as Markdown you can paste into a doc or a submission.",
    steps: ["Open the channel → Merge → Export only.", "Copy or download the Markdown."],
    go: (ui) => ui.setModal({ type: "export" }), goLabel: "Export now",
  },
  {
    id: "history", title: "Go back in time",
    what: "Every decision is logged. Return to any point and the counts and memory roll back with it.",
    steps: ["Right panel → History.", "Hover an entry → Return to this point."],
    go: (ui) => ui.setTab("history"), goLabel: "Open History",
  },
  {
    id: "key", title: "Bring your own AI key",
    what: "Agents you own can run on your own aicodewith.ai key. Other members never see it.",
    steps: ["Settings (gear, bottom left) → Your key.", "Paste the key. Create your own agent there too."],
    go: (ui) => ui.setModal({ type: "settings" }), goLabel: "Open Settings",
  },
];

export function HelpButton({ onOpen }: { onOpen: () => void }) {
  return <button className="helpb" onClick={onOpen} aria-label="How to use Synapsis" title="How to use Synapsis">?</button>;
}

export function HelpPanel({ onClose }: { onClose: () => void }) {
  const ui = useUI();
  const list = GUIDES.filter((g) => g.id !== "ripple" || ui.S.template === "demo");
  const key = `synapsis.help.${ui.S.slug}`;
  const [done, setDone] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem(key) || "[]")); } catch { return new Set(); }
  });
  const [open, setOpen] = useState<string | null>(() => list.find((g) => !done.has(g.id))?.id || null);
  useEffect(() => { localStorage.setItem(key, JSON.stringify([...done])); }, [done, key]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const tick = (id: string) => setDone((d) => { const n = new Set(d); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <aside className="helpp" role="dialog" aria-label="How to use Synapsis">
      <div className="hh">
        <div>
          <b>Try every feature</b>
          <div className="mut" style={{ fontSize: 12 }}>{done.size} of {list.length} done · tip: use two windows to play two people</div>
        </div>
        <button className="tbtn icon" onClick={onClose} aria-label="Close help">×</button>
      </div>
      <div className="hbar"><span style={{ width: `${(done.size / list.length) * 100}%` }} /></div>
      <div className="hl">
        {list.map((g, i) => {
          const isOpen = open === g.id;
          const ok = done.has(g.id);
          return (
            <div key={g.id} className={`hg ${isOpen ? "open" : ""} ${ok ? "ok" : ""}`}>
              <button className="ht" onClick={() => setOpen(isOpen ? null : g.id)} aria-expanded={isOpen}>
                <span className="hn">{ok ? "✓" : i + 1}</span>{g.title}
              </button>
              {isOpen && (
                <div className="hb">
                  <p>{g.what}</p>
                  <ol>{g.steps.map((s, j) => <li key={j}>{s}</li>)}</ol>
                  <div className="ha">
                    {g.go && <button className="btn sm" onClick={() => { g.go!(ui); if (window.matchMedia("(max-width:760px)").matches) onClose(); }}>{g.goLabel}</button>}
                    <button className="btn ghost sm" onClick={() => { tick(g.id); if (!ok) setOpen(list[i + 1]?.id || null); }}>{ok ? "Mark not done" : "Done, next"}</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="hf mut">New here? Start a <Link className="lnk" href="/">hackathon team</Link> from scratch and follow the steps in order.</div>
    </aside>
  );
}
