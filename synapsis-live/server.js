// Synapsis working prototype server.
// - Serves the web client (public/index.html)
// - Holds the shared project state: people, agents, channels, threads, findings, shared memory
// - Pushes every change to every open browser in real time (Server-Sent Events)
// - Runs AI agents with Claude when credentials are available, scripted agents otherwise
//
// Run:  npm start      (optional: set ANTHROPIC_API_KEY first for live Claude agents)

import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const MODEL = process.env.SYNAPSIS_MODEL || "claude-opus-5-5";

// ---------------------------------------------------------------- Claude
let client = null;
if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE) {
  try { client = new Anthropic(); } catch (e) { console.error("Could not create Claude client:", e.message); }
}
let aiError = null;

async function ask(system, user) {
  if (!client) return null;
  try {
    const res = await client.beta.messages.create(
      {
        model: MODEL,
        max_tokens: 4000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        system,
        messages: [{ role: "user", content: user }],
      },
      { timeout: 90_000 },
    );
    if (res.stop_reason === "refusal") return null;
    aiError = null;
    return res.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
  } catch (e) {
    aiError = `${e.status || ""} ${e.message}`.trim();
    console.error("[claude]", aiError);
    broadcast();
    return null;
  }
}
function parseJSON(t) {
  if (!t) return null;
  const m = t.match(/[\[{][\s\S]*[\]}]/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

// ---------------------------------------------------------------- state
const S = {
  people: {},
  agents: { planner: { id: "planner", name: "Coordinator", handle: "Coordinator", task: "coordination", status: "idle", instr: {} } },
  conts: { general: { id: "general", type: "channel", name: "general", desc: "Set the team goal with /goal", messages: [] } },
  threadOrder: [], msgs: {}, findings: {}, memory: [], spend: 0, typing: {},
};
for (const [id, name] of [["jongree", "Jongree"], ["lia", "Lia"], ["utku", "Utku"]]) addPerson(id, name);

let seq = 0;
const uid = (p) => `${p}${++seq}`;
const hm = () => new Date().toTimeString().slice(0, 5);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const nameOf = (id) => S.people[id]?.name || S.agents[id]?.name || "Synapsis";
const threads = () => S.threadOrder.map((id) => S.conts[id]);

function addPerson(id, name) {
  S.people[id] = { id, name, handle: name.replace(/\W/g, ""), ini: name.slice(0, 2).toUpperCase(), online: false, seen: false };
  return S.people[id];
}
function byHandle(h) {
  h = h.toLowerCase();
  for (const p of Object.values(S.people)) if (p.handle.toLowerCase() === h) return { kind: "person", o: p };
  for (const a of Object.values(S.agents)) if (a.handle.toLowerCase() === h) return { kind: "agent", o: a };
  return null;
}
function mentions(text) {
  const out = []; const re = /@(\w+)/g; let m;
  while ((m = re.exec(text))) { const r = byHandle(m[1]); if (r && !out.find((x) => x.o.id === r.o.id)) out.push(r); }
  return out;
}
function findThread(q) {
  q = (q || "").trim().toLowerCase().replace(/^#/, "");
  if (!q) return null;
  return threads().find((t) => t.name.toLowerCase() === q) || threads().find((t) => t.name.toLowerCase().startsWith(q)) || null;
}

function post(cid, m) {
  m.id = uid("m"); m.cid = cid; m.time = hm();
  S.msgs[m.id] = m; S.conts[cid].messages.push(m);
  if (m.atype === "agent") S.spend += 600 + Math.floor(Math.random() * 1400);
  broadcast();
  return m;
}
const sys = (cid, text, extra) => post(cid, { atype: "system", text, ...(extra || {}) });

// Agent posts after "typing". `produce` may be a string or an async function returning {text, ...extra}.
async function agentSay(aid, cid, produce, opts = {}, minDelay = 700) {
  const set = (S.typing[cid] ||= new Set()); set.add(aid); broadcast();
  const started = Date.now();
  let out = typeof produce === "function" ? await produce() : { text: produce };
  if (typeof out === "string") out = { text: out };
  const wait = minDelay - (Date.now() - started);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  set.delete(aid);
  return post(cid, { atype: "agent", author: aid, ...opts, ...out });
}

function addFinding(t, aid, msgId, f) {
  if (f.tag) t.findings = t.findings.filter((id) => { const g = S.findings[id]; return !(g.tag === f.tag && !g.merged && g.agent === aid); });
  const id = uid("f");
  S.findings[id] = { id, tid: t.id, agent: aid, msg: msgId, merged: false, kind: f.kind || "Note", text: String(f.text || ""), tag: f.tag || null };
  t.findings.push(id); broadcast();
  return id;
}

function context(cid, n = 14) {
  return S.conts[cid].messages.filter((m) => m.atype !== "system").slice(-n)
    .map((m) => `${nameOf(m.author)}: ${m.text}`).join("\n");
}
function goalText() {
  const g = S.conts.general;
  const first = g.messages.find((m) => m.atype === "person");
  return [g.desc, first ? `First message: ${first.text}` : ""].filter(Boolean).join("\n");
}
function memoryText() {
  const mem = S.memory.filter((x) => !x.sup);
  return mem.length ? mem.map((x) => `- [${x.kind}] ${x.text}`).join("\n") : "(nothing approved yet)";
}

// ---------------------------------------------------------------- scripted fallback
const SCRIPTS = {
  demo: [{ kind: "Decision", text: "Build a scripted demo first; connect real AI only if time allows." },
    { kind: "Recommendation", text: "Spend 3 minutes of the 5-minute pitch on the live demo.", tag: "time" },
    { kind: "Open question", text: "Show split view first, or the merge request first?" }],
  deck: [{ kind: "Decision", text: "Main pitch is 12 slides; extra detail goes in a Q&A appendix." },
    { kind: "Recommendation", text: "Spend 3 minutes of the 5-minute pitch on slides.", tag: "time" },
    { kind: "Open question", text: "Who presents which slides?" }],
  research: [{ kind: "Risk", text: "Demo (3 min) plus slides (3 min) is 6 minutes against a 5-minute limit." },
    { kind: "Recommendation", text: "Split the 5 minutes: 2 minutes of demo, 3 minutes of slides." }],
};
const scriptFor = (task) => {
  const k = Object.keys(SCRIPTS).find((k) => task.toLowerCase().includes(k));
  return k ? SCRIPTS[k].map((f) => ({ ...f })) :
    [{ kind: "Recommendation", text: `First draft of the ${task} plan is ready for review.` },
      { kind: "Open question", text: `What does success look like for ${task}?` }];
};
const TOPICS = [
  { tag: "deck style", opts: [["neon green", /neon|green|lime/i], ["monochrome", /monochrome|black and white|grey|gray/i]] },
  { tag: "pricing style", opts: [["aggressive discounts", /aggressive|discount/i], ["premium pricing", /premium|keep prices/i]] },
  { tag: "database", opts: [["Postgres", /postgres/i], ["SQLite", /sqlite/i], ["Firebase", /firebase/i]] },
  { tag: "login", opts: [["skip login", /skip login|no login/i], ["keep login", /keep login|add login/i]] },
];
function topics(text) {
  const out = [];
  for (const T of TOPICS) for (const [v, re] of T.opts) if (re.test(text)) { out.push({ tag: T.tag, value: v }); break; }
  return out;
}
const KINDS = ["Decision", "Recommendation", "Risk", "Open question"];
const cleanFinding = (f) => f && f.text ? { kind: KINDS.includes(f.kind) ? f.kind : "Recommendation", text: String(f.text).slice(0, 220), tag: f.tag ? String(f.tag).toLowerCase() : null } : null;

// ---------------------------------------------------------------- actions
function send(me, cid, raw) {
  const text = String(raw || "").trim();
  const c = S.conts[cid];
  if (!text || !c) return { error: "Nothing to send." };
  if (c.archived) return { error: "This thread is archived." };
  const m = post(cid, { atype: "person", author: me, text });
  if (text.startsWith("/")) return runCommand(me, cid, m, text);
  const ho = text.match(/@(\w+)\s+take over\s+(?:the\s+)?#?([\w-]+)/i);
  if (ho) { const p = byHandle(ho[1]); const t = findThread(ho[2]); if (p?.kind === "person" && t) handoff(me, t, p.o, m); }
  for (const r of mentions(text)) if (r.kind === "agent") agentRespond(r.o, m, cid);
  return { ok: true };
}

function runCommand(me, cid, m, text) {
  const cmd = text.split(/\s+/)[0].toLowerCase();
  const arg = text.slice(cmd.length).trim();
  if (cmd === "/goal") { if (!arg) return sys(cid, "Add the goal, for example /goal Ship the demo by 14:00", { visibleTo: me }); S.conts.general.desc = `Goal: ${arg}`; sys(cid, `${nameOf(me)} set the team goal: ${arg}`); return { ok: true }; }
  if (cmd === "/split") { cmdSplit(me, cid, m, arg); return { ok: true }; }
  if (cmd === "/thread") return cmdThread(me, cid, arg);
  if (cmd === "/merge") return cmdMerge(me, cid, arg);
  if (cmd === "/summary") { postSummary(cid, m, null); return { ok: true }; }
  if (cmd === "/help") { sys(cid, "Commands", { card: { type: "help" }, visibleTo: me }); return { ok: true }; }
  sys(cid, `Unknown command ${cmd}. Type /help to see commands.`, { visibleTo: me });
  return { ok: true };
}

function agentRespond(a, m, cid) {
  if (a.status === "merged") { const to = S.agents[a.mergedInto]; sys(cid, `${a.name} was merged into ${to.name}. ${to.name} will answer.`); return agentRespond(to, m, cid); }
  if (a.status === "paused") { agentSay(a.id, cid, "I'm paused until the conflict above is resolved.", { replyTo: m.id }, 400); return; }
  const tps = topics(m.text);
  for (const tp of tps) {
    const prev = a.instr[tp.tag];
    if (prev && prev.value !== tp.value && prev.by !== m.author) {
      a.status = "paused"; broadcast();
      agentSay(a.id, cid, `I've stopped. I got two different instructions about ${tp.tag}. Which one should I follow?`,
        { replyTo: m.id, card: { type: "conflict", agent: a.id, tag: tp.tag, opts: [{ value: prev.value, by: prev.by, msg: prev.msg }, { value: tp.value, by: m.author, msg: m.id }], state: "open" } });
      return;
    }
  }
  tps.forEach((tp) => (a.instr[tp.tag] = { value: tp.value, by: m.author, msg: m.id }));
  if (a.id === "planner") return coordinatorRespond(m, cid);
  const t = S.conts[cid].type === "thread" ? S.conts[cid] : null;
  const clean = m.text.replace(/@\w+/g, "").trim();
  agentSay(a.id, cid, async () => {
    const raw = await ask(
      `You are ${a.name}, an AI agent inside Synapsis, a team chat where people and AI agents split work into branches and merge only approved decisions. Your branch task: ${a.task}. Be concrete and brief. Reply ONLY with JSON: {"reply": "1-3 sentences", "finding": null or {"kind": "Decision|Recommendation|Risk|Open question", "text": "one sentence under 25 words"}}. Include a finding only when the message changes or adds to your work.`,
      `Team goal:\n${goalText()}\n\nApproved shared memory:\n${memoryText()}\n\nRecent messages in #${S.conts[cid].name}:\n${context(cid)}\n\nRespond to the latest message from ${nameOf(m.author)}: "${m.text}"`);
    const j = parseJSON(raw);
    if (j?.reply) return { text: String(j.reply), _finding: cleanFinding(j.finding) };
    if (tps.length) return { text: `Got it. Updated my ${a.task} draft: ${tps.map((tp) => `${tp.tag} = ${tp.value}`).join(", ")}.`, _finding: null };
    return { text: `On it. I'll fold that into the ${a.task} draft.`, _finding: clean ? { kind: "Note", text: `${nameOf(m.author)}: "${clean}"` } : null };
  }, { replyTo: m.id }, 800).then((r) => {
    if (!t) return;
    if (tps.length) tps.forEach((tp) => addFinding(t, a.id, r.id, { kind: "Decision", text: `${cap(tp.tag)}: ${tp.value} (asked by ${nameOf(m.author)})`, tag: tp.tag }));
    else if (r._finding) addFinding(t, a.id, r.id, r._finding);
    delete r._finding;
  });
}

function coordinatorRespond(m, cid) {
  const mem = S.memory.filter((x) => !x.sup);
  const planish = /plan|next|summar|decid|status|what/i.test(m.text);
  if (mem.length && planish) {
    agentSay("planner", cid, async () => {
      const raw = await ask("You are the Coordinator agent in Synapsis. Use ONLY the approved decisions you are given. Never add new facts. Answer in 2-3 plain sentences, no lists.",
        `Approved decisions:\n${memoryText()}\n\nQuestion from ${nameOf(m.author)}: ${m.text}`);
      return { text: raw || "Here's the plan, built only from what the team approved in merge requests:", card: { type: "plan", ids: mem.map((x) => x.id) } };
    }, { replyTo: m.id }, 1000);
    return;
  }
  agentSay("planner", cid, async () => {
    const raw = await ask("You are the Coordinator agent in Synapsis, a team chat. You help split goals into parallel branches (/split task, task) and merge approved results (/merge Thread). Answer in 1-3 short sentences.",
      `Team goal:\n${goalText()}\n\nApproved memory:\n${memoryText()}\n\nRecent messages:\n${context(cid)}\n\nReply to ${nameOf(m.author)}: ${m.text}`);
    return raw || (mem.length ? "Nothing has been merged yet that answers that." : "I can split this goal into parallel branches. Try /split with a few tasks, for example /split demo, deck, research.");
  }, { replyTo: m.id }, 900);
}

function postSummary(cid, m, forId) {
  const ts = threads(), merged = ts.filter((t) => t.archived), active = ts.filter((t) => !t.archived);
  const mem = S.memory.filter((x) => !x.sup), paused = Object.values(S.agents).filter((a) => a.status === "paused");
  const lines = [`${ts.length} thread(s): ${active.length} active${active.length ? ` (${active.map((t) => "#" + t.name).join(", ")})` : ""}, ${merged.length} merged.`,
    `${mem.length} approved item(s) in shared memory${mem.length ? ": " + mem.slice(-3).map((x) => `"${x.text}"`).join("; ") : ""}.`,
    `${Object.values(S.agents).filter((a) => a.status !== "merged").length} AI agents on the team.`];
  if (paused.length) lines.push(`Waiting on a person: ${paused.map((a) => a.name).join(", ")} paused on a conflict.`);
  agentSay("planner", cid, forId ? `Welcome, ${nameOf(forId)}. Here's what you missed:` : "Here's where things stand:",
    { replyTo: m ? m.id : null, visibleTo: forId || null, card: { type: "summary", lines } }, 600);
}

function cmdSplit(me, cid, m, arg) {
  let tasks = arg.split(/[,;|]|\band\b/).map((s) => s.trim().toLowerCase()).filter(Boolean).slice(0, 5);
  agentSay("planner", cid, async () => {
    if (!tasks.length) {
      const j = parseJSON(await ask("You split a team goal into 2-4 parallel workstreams. Reply ONLY with a JSON array of short lowercase task names (1-2 words each).", `Team goal:\n${goalText()}\n\nRecent messages:\n${context("general")}`));
      tasks = Array.isArray(j) ? j.map((x) => String(x).toLowerCase().slice(0, 30)).filter(Boolean).slice(0, 4) : [];
      if (!tasks.length) tasks = ["research", "build", "pitch"];
    }
    return { text: `Here's how I'd split this. Confirm to add ${tasks.length} agents to the team.`, card: { type: "split", tasks, state: "pending" } };
  }, { replyTo: m.id }, 900);
}
function makeAgent(task) {
  const h = cap(task.split(/\s+/)[0].replace(/[^\w]/g, "")) || "Agent"; let hh = h, n = 2;
  while (byHandle(hh)) hh = h + n++;
  const id = uid("a"); S.agents[id] = { id, name: `${hh} Agent`, handle: hh, task, status: "idle", instr: {} };
  return id;
}
function confirmSplit(me, msgId) {
  const msg = S.msgs[msgId]; const c = msg?.card;
  if (!c || c.type !== "split" || c.state !== "pending") return { error: "That split was already handled." };
  c.state = "confirmed";
  const ids = c.tasks.map(makeAgent);
  sys(msg.cid, `${nameOf(me)} confirmed the split. ${ids.map(nameOf).join(", ")} joined the team.`);
  const groups = ids.length >= 3 ? [{ name: S.agents[ids[0]].handle, agents: [ids[0]] }, { name: S.agents[ids[1]].handle, agents: ids.slice(1) }]
    : ids.map((i) => ({ name: S.agents[i].handle, agents: [i] }));
  agentSay("planner", msg.cid, "Suggested threads. You decide which agents work together. You can also make your own with /thread or the + button.", { card: { type: "suggest", groups, state: "pending" } }, 700);
  return { ok: true };
}
function cancelSplit(me, msgId) {
  const msg = S.msgs[msgId]; if (msg?.card?.state !== "pending") return { error: "Already handled." };
  msg.card.state = "cancelled"; sys(msg.cid, `${nameOf(me)} cancelled the split.`); return { ok: true };
}
function acceptSuggest(me, msgId) {
  const msg = S.msgs[msgId]; const c = msg?.card;
  if (!c || c.state !== "pending") return { error: "Already handled." };
  c.state = "created"; c.groups.forEach((g) => createThread(me, g.name, g.agents, [me], msg.cid));
  return { ok: true };
}
function cmdThread(me, cid, arg) {
  const name = arg.split("@")[0].trim().replace(/^#/, "").replace(/\s+/g, "-");
  if (!name) { sys(cid, "Give the thread a name, for example /thread Pitch @Deck @Research", { visibleTo: me }); return { ok: true }; }
  const ms = mentions(arg);
  const ag = ms.filter((x) => x.kind === "agent" && x.o.status !== "merged" && x.o.id !== "planner").map((x) => x.o.id);
  const pp = ms.filter((x) => x.kind === "person").map((x) => x.o.id); if (!pp.includes(me)) pp.unshift(me);
  const t = createThread(me, name, ag, pp, cid);
  return { ok: true, tid: t.id };
}
function createThread(me, name, agentIds, peopleIds, fromCid) {
  name = String(name).trim().replace(/\s+/g, "-").slice(0, 40) || "thread";
  let nm = name, n = 2; while (threads().some((t) => t.name.toLowerCase() === nm.toLowerCase())) nm = name + n++;
  const id = uid("t");
  const t = { id, type: "thread", name: nm, agents: agentIds.filter((a) => S.agents[a]), people: peopleIds.filter((p) => S.people[p]), owner: me, status: agentIds.length ? "working" : "open", messages: [], findings: [], archived: false };
  S.conts[id] = t; S.threadOrder.push(id);
  sys(fromCid || "general", `${nameOf(me)} created thread #${nm}${t.agents.length ? " with " + t.agents.map(nameOf).join(", ") : ""}`, { card: { type: "openThread", tid: id } });
  sys(id, `Thread created by ${nameOf(me)}. ${t.agents.length ? "Agents: " + t.agents.map(nameOf).join(", ") + "." : "No agents yet."}`);
  t.agents.forEach((aid, i) => runBranch(t, aid, i));
  return t;
}
async function runBranch(t, aid, i) {
  const a = S.agents[aid];
  await new Promise((r) => setTimeout(r, 300 + i * 400));
  a.status = "working";
  await agentSay(aid, t.id, `Starting on ${a.task}. I'll post findings here.`, {}, 500);
  const r = await agentSay(aid, t.id, async () => {
    const j = parseJSON(await ask(
      `You are ${a.name}, an AI agent working one branch of a team project inside Synapsis. Produce your first-pass findings for your branch. Reply ONLY with a JSON array of 2-4 objects: {"kind": "Decision" | "Recommendation" | "Risk" | "Open question", "text": "one concrete sentence under 25 words", "tag": "budget" | "time" | "scope" | "style" | null}. Use a tag only when the finding claims a shared limited resource (money, time) or sets a team-wide choice; otherwise null.`,
      `Your branch: ${a.task}\nThread: #${t.name}\n\nTeam goal:\n${goalText()}\n\nAlready approved (do not repeat):\n${memoryText()}\n\nRecent team chat:\n${context("general", 10)}`));
    const fs = Array.isArray(j) ? j.map(cleanFinding).filter(Boolean).slice(0, 4) : [];
    return { text: `First pass on ${a.task} is done. Here's what I found:`, card: { type: "result", findings: [] }, _fs: fs.length ? fs : scriptFor(a.task) };
  }, {}, 1500 + i * 800);
  for (const f of r._fs) r.card.findings.push(addFinding(t, aid, r.id, f));
  delete r._fs;
  if (a.status === "working") a.status = "idle";
  if (!t.archived && t.agents.every((x) => S.agents[x].status !== "working")) { t.status = "ready"; r.card.ready = true; }
  broadcast();
}
function handoff(me, t, person, m) {
  const prev = t.owner; t.owner = person.id; if (!t.people.includes(person.id)) t.people.push(person.id);
  const recent = t.messages.filter((x) => x.atype !== "system").length;
  sys(m.cid, `Handoff: #${t.name} is now owned by ${person.name} (was ${nameOf(prev)})`, { card: { type: "handoff", tid: t.id, count: Math.min(recent, 10), fcount: t.findings.length } });
  if (m.cid !== t.id) sys(t.id, `${nameOf(me)} handed this thread to ${person.name}. Context attached.`);
}
function cmdMerge(me, cid, arg) {
  const ms = mentions(arg).filter((x) => x.kind === "agent");
  if (ms.length >= 2) { mergeAgents(me, cid, ms.map((x) => x.o)); return { ok: true }; }
  const t = arg ? findThread(arg) : (S.conts[cid].type === "thread" ? S.conts[cid] : null);
  if (!t) { sys(cid, arg ? `No thread called "${arg}".` : "Name a thread to merge, for example /merge Pitch", { visibleTo: me }); return { ok: true }; }
  if (t.archived) { sys(cid, `#${t.name} was already merged.`, { visibleTo: me }); return { ok: true }; }
  return { ok: true, openMR: t.id };
}
function mergeAgents(me, cid, list) {
  const target = list[0];
  const others = list.slice(1).filter((o) => o.id !== target.id && o.id !== "planner" && o.status !== "merged");
  if (!others.length || target.status === "merged") return sys(cid, "Pick two different active agents, for example /merge @Deck @Research", { visibleTo: me });
  others.forEach((o) => {
    const f = Object.values(S.findings).filter((x) => x.agent === o.id).length, i = Object.keys(o.instr).length; let th = 0;
    threads().forEach((t) => { if (t.agents.includes(o.id)) { th++; t.agents = t.agents.filter((x) => x !== o.id); if (!t.agents.includes(target.id)) t.agents.push(target.id); } });
    Object.entries(o.instr).forEach(([k, v]) => { if (!target.instr[k]) target.instr[k] = v; });
    if (o.status === "paused" && target.status !== "paused") target.status = "idle";
    o.status = "merged"; o.mergedInto = target.id; target.task += " and " + o.task;
    sys(cid, `${o.name} merged into ${target.name}`, { card: { type: "agentMerge", f, i, th } });
  });
  agentSay(target.id, cid, `I now cover ${target.task}, with the full context from ${others.map((o) => o.name).join(", ")}.`, {}, 700);
}
function conflictsFor(t) {
  const fs = t.findings.map((id) => S.findings[id]).filter((f) => !f.merged);
  const out = [];
  fs.forEach((f) => { if (!f.tag) return; const mm = S.memory.find((x) => !x.sup && x.tag === f.tag && x.text !== f.text); if (mm) out.push({ f, other: mm }); });
  return { fs, out };
}
function toMemory(me, f, t) {
  f.merged = true;
  const x = { id: uid("k"), text: f.text, kind: f.kind, tag: f.tag, tid: t.id, threadName: t.name, msg: f.msg, agent: f.agent, approver: me, sup: false };
  S.memory.push(x); return x;
}
function approveMR(me, tid, picked = [], choices = {}) {
  const t = S.conts[tid];
  if (!t || t.type !== "thread") return { error: "Thread not found." };
  if (t.archived) return { error: `#${t.name} was already merged.` };
  const { fs, out } = conflictsFor(t);
  const conflictIds = new Set(out.map((c) => c.f.id));
  const pickedFs = fs.filter((f) => picked.includes(f.id) && !conflictIds.has(f.id));
  const choiceOf = (c) => choices[c.f.id] || "open";
  if (!pickedFs.length && !out.some((c) => choiceOf(c) !== "existing")) return { error: "Select at least one item to merge, or press Cancel." };
  const added = pickedFs.map((f) => toMemory(me, f, t));
  out.forEach((c) => {
    const ch = choiceOf(c);
    if (ch === "this") { c.other.sup = true; added.push(toMemory(me, c.f, t)); }
    else if (ch === "neither") { c.other.sup = true; }
    else if (ch === "open") { c.other.sup = true; const q = toMemory(me, c.f, t); q.kind = "Open question"; q.tag = null; q.text = `${cap(c.f.tag)} needs a decision: "${c.f.text}" vs "${c.other.text}"`; added.push(q); }
  });
  const left = t.findings.filter((id) => !S.findings[id].merged).length;
  t.archived = true; t.status = "merged"; t.mergedBy = me;
  t.agents.forEach((a) => { if (S.agents[a].status === "working") S.agents[a].status = "idle"; });
  sys(t.id, `Merged into #general by ${nameOf(me)}. This thread is archived and read-only.`);
  post("general", { atype: "system", text: `${nameOf(me)} merged #${t.name} into #general`, card: { type: "mergeResult", tid: t.id, items: added.map((x) => x.id), left } });
  return { ok: true };
}
function resolveConflict(me, msgId, i) {
  const msg = S.msgs[msgId]; const c = msg?.card;
  if (!c || c.type !== "conflict" || c.state !== "open") return { error: "That conflict was already resolved." };
  const o = c.opts[i]; if (!o) return { error: "Unknown option." };
  c.state = "resolved"; c.chosen = i; c.by = me;
  const a = S.agents[c.agent]; const ag = a.status === "merged" ? S.agents[a.mergedInto] : a;
  ag.instr[c.tag] = { value: o.value, by: me, msg: msg.id }; ag.status = "idle";
  const t = S.conts[msg.cid].type === "thread" ? S.conts[msg.cid] : null;
  agentSay(ag.id, msg.cid, `Thanks, ${nameOf(me)}. Going with ${o.value}. Resuming work.`, { replyTo: msg.id }, 600)
    .then((r) => { if (t) addFinding(t, ag.id, r.id, { kind: "Decision", text: `${cap(c.tag)}: ${o.value} (chosen by ${nameOf(me)} after a conflict)`, tag: c.tag }); });
  broadcast();
  return { ok: true };
}
function join(name) {
  name = String(name || "").trim().slice(0, 24);
  if (!name) return { error: "Enter your name." };
  let p = Object.values(S.people).find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (!p) {
    let id = name.toLowerCase().replace(/\W/g, "") || "person"; let n = 2;
    while (S.people[id] || S.agents[id]) id = id.replace(/\d+$/, "") + n++;
    p = addPerson(id, name);
    broadcast();
  }
  return { ok: true, id: p.id };
}

// ---------------------------------------------------------------- realtime
const clients = new Map(); // res -> personId
let pending = null;
function snapshot() {
  const typing = {}; for (const [k, v] of Object.entries(S.typing)) typing[k] = [...v];
  return JSON.stringify({ ...S, typing, ai: { on: !!client, model: client ? MODEL : null, error: aiError } });
}
function broadcast() {
  if (pending) return;
  pending = setTimeout(() => {
    pending = null; const data = `data: ${snapshot()}\n\n`;
    for (const res of clients.keys()) res.write(data);
  }, 40);
}
function presence() {
  const online = new Set(clients.values());
  for (const p of Object.values(S.people)) p.online = online.has(p.id);
  broadcast();
}

const ACTIONS = {
  send: (me, b) => send(me, b.cid, b.text),
  confirmSplit: (me, b) => confirmSplit(me, b.msg),
  cancelSplit: (me, b) => cancelSplit(me, b.msg),
  acceptSuggest: (me, b) => acceptSuggest(me, b.msg),
  resolve: (me, b) => resolveConflict(me, b.msg, Number(b.i)),
  approveMR: (me, b) => approveMR(me, b.tid, b.picked || [], b.choices || {}),
  createThread: (me, b) => { const t = createThread(me, b.name, b.agents || [], b.people || [me], "general"); return { ok: true, tid: t.id }; },
};

function readBody(req) {
  return new Promise((resolve) => {
    let d = ""; req.on("data", (c) => { d += c; if (d.length > 1e5) req.destroy(); });
    req.on("end", () => { try { resolve(JSON.parse(d || "{}")); } catch { resolve({}); } });
  });
}
function json(res, code, obj) { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); }

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    return fs.createReadStream(path.join(here, "public", "index.html")).pipe(res);
  }
  if (req.method === "GET" && url.pathname === "/events") {
    const me = url.searchParams.get("me");
    if (!S.people[me]) return json(res, 400, { error: "Join first." });
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
    clients.set(res, me);
    const p = S.people[me];
    const firstVisit = !p.seen; p.seen = true;
    presence();
    res.write(`data: ${snapshot()}\n\n`);
    if (firstVisit && S.conts.general.messages.some((m) => m.atype === "person")) {
      sys("general", `${p.name} joined the workspace.`);
      postSummary("general", null, me);
    }
    const ping = setInterval(() => res.write(": ping\n\n"), 20000);
    req.on("close", () => { clearInterval(ping); clients.delete(res); presence(); });
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/people") return json(res, 200, { names: Object.values(S.people).map((p) => p.name) });
  if (req.method === "POST" && url.pathname === "/api/join") return json(res, 200, join((await readBody(req)).name));
  if (req.method === "POST" && url.pathname === "/api/action") {
    const b = await readBody(req);
    if (!S.people[b.me]) return json(res, 400, { error: "Join first." });
    const fn = ACTIONS[b.type];
    if (!fn) return json(res, 400, { error: "Unknown action." });
    try { return json(res, 200, fn(b.me, b) || { ok: true }); }
    catch (e) { console.error(e); return json(res, 500, { error: "Something went wrong on the server." }); }
  }
  json(res, 404, { error: "Not found" });
});

server.listen(PORT, () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === "IPv4" && !i.internal).map((i) => i.address);
  console.log(`\nSynapsis is running.`);
  console.log(`  This laptop:      http://localhost:${PORT}`);
  ips.forEach((ip) => console.log(`  Same Wi-Fi:       http://${ip}:${PORT}`));
  console.log(client ? `  Agents:           live Claude (${MODEL})` : `  Agents:           scripted (set ANTHROPIC_API_KEY for live Claude agents)`);
  console.log("");
});
