// Synapsis product logic: commands, agents, findings, live conflicts, approvals, merge, history.
// Pure state changes happen inside `mutate`; model calls happen between mutations.
import { mutate, load, create, storageMode, recordMembership } from "./store";
import { ask, listModels, parseJSON, CALL_CAP, DEFAULT_MODEL, hasServerKey } from "./llm";
import { newServer, person, FIXTURES, BUILD_FIXTURES, PR_FIXTURE, BUILD_PR_FIXTURE, AUDIENCE_CHOICE, AUDIENCE_RIPPLE, FIXTURES_ZH, PR_FIXTURE_ZH, AUDIENCE_CHOICE_ZH, AUDIENCE_RIPPLE_ZH, ZH_TASKS, ZH_AGENT_NAMES } from "./seed";
import { ancestors, contextIds, descendants, parentOf } from "./tree";
import type { Agent, Card, Channel, Conflict, Finding, FindingKind, FindingStatus, Msg, PublicState, ServerState, Thread, PRCard } from "./types";

// ------------------------------------------------------------------ context
/** One human action. Collects background work and enforces the agent loop breaker. */
export class Ctx {
  jobs: Promise<unknown>[] = [];
  replies = 0;
  constructor(public slug: string, public maxReplies = 3) {}
  bg(p: Promise<unknown>) {
    this.jobs.push(p.catch((e) => console.error("[synapsis job]", e)));
  }
  /** Loop breaker: at most `maxReplies` agent replies per human action. */
  allow() {
    if (this.replies >= this.maxReplies) return false;
    this.replies++;
    return true;
  }
  async drain() {
    let n = 0;
    while (n < this.jobs.length) {
      const batch = this.jobs.slice(n);
      n = this.jobs.length;
      await Promise.allSettled(batch);
    }
  }
}

// ------------------------------------------------------------------ small helpers
const KINDS: FindingKind[] = ["Decision", "Recommendation", "Risk", "Open question", "Note"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cap1 = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const hm = () => new Date().toTimeString().slice(0, 5);
const uid = (s: ServerState, p: string) => `${p}${++s.seq}`;
export const money = (n: number, cur = "HK$") => `${cur}${Math.round(n).toLocaleString("en-US")}`;
const nameOf = (s: ServerState, id?: string | null) => (id && (s.people[id]?.name || s.agents[id]?.name)) || "Synapsis";
const threads = (s: ServerState) => s.threadOrder.map((id) => s.conts[id] as Thread).filter(Boolean);
const chanOf = (s: ServerState, cid: string): Channel => {
  const c = s.conts[cid];
  return (c?.type === "thread" ? s.conts[c.channelId] : c) as Channel;
};
/** A Chinese room (lang "zh") gets its scripted text and system messages in Simplified Chinese. */
const isZh = (s: { lang?: string } | null | undefined) => s?.lang === "zh";
const L = (s: { lang?: string } | null | undefined, en: string, zh: string) => (isZh(s) ? zh : en);
const zhLabel = (task: string) => ZH_TASKS.find((z) => z[1] === task)?.[2];
const agentName = (s: ServerState, h: string) => (isZh(s) ? ZH_AGENT_NAMES[h.replace(/\d+$/, "")] ? ZH_AGENT_NAMES[h.replace(/\d+$/, "")] + (h.match(/\d+$/)?.[0] || "") : `${h} 智能体` : `${h} Agent`);
/** Too short to act on: under 6 words, or under 10 characters for Chinese (no spaces between words). */
const tooShort = (t: string, n = 6) => (/[\u4e00-\u9fff]/.test(t) ? t.replace(/\s/g, "").length < n * 2 : t.split(/\s+/).length < n);

function byHandle(s: ServerState, h: string) {
  const l = h.toLowerCase();
  for (const p of Object.values(s.people)) if (p.handle.toLowerCase() === l) return { kind: "person" as const, id: p.id };
  for (const a of Object.values(s.agents)) if (a.handle.toLowerCase() === l) return { kind: "agent" as const, id: a.id };
  return null;
}
function mentions(s: ServerState, text: string) {
  const out: { kind: "person" | "agent"; id: string }[] = [];
  for (const m of text.matchAll(/@(\w+)/g)) {
    const r = byHandle(s, m[1]);
    if (r && !out.find((x) => x.id === r.id)) out.push(r);
  }
  return out;
}

function post(s: ServerState, cid: string, m: Partial<Msg> & { atype: Msg["atype"]; text: string }): Msg {
  const msg: Msg = { id: uid(s, "m"), cid, time: hm(), at: Date.now(), ...m } as Msg;
  s.conts[cid].messages.push(msg);
  return msg;
}
const sys = (s: ServerState, cid: string, text: string, extra: Partial<Msg> = {}) => post(s, cid, { atype: "system", text, ...extra });
function findMsg(s: ServerState, id: string): Msg | undefined {
  for (const c of Object.values(s.conts)) {
    const m = c.messages.find((x) => x.id === id);
    if (m) return m;
  }
}

function statuses(s: ServerState) {
  const o: Record<string, FindingStatus> = {};
  for (const f of Object.values(s.findings)) o[f.id] = f.status;
  return o;
}
function log(s: ServerState, actor: string, action: string, text: string) {
  s.history.push({ id: uid(s, "h"), at: Date.now(), time: hm(), actor, action, text, statuses: statuses(s) });
}

function approvedBudget(s: ServerState, channelId: string, exceptAuthor?: string) {
  return Object.values(s.findings)
    .filter((f) => f.channelId === channelId && f.tag === "budget" && f.status === "approved" && f.author !== exceptAuthor)
    .reduce((a, f) => a + (f.amount || 0), 0);
}

const words = (t: string) => new Set(t.toLowerCase().match(/[a-z0-9]{4,}/g) || []);
function suggestFor(s: ServerState, channelId: string, tag: string | null, amount: number | null, text = "", kind = "") {
  const ch = s.conts[channelId] as Channel;
  if (tag === "budget" && amount && ch.caps.budget) {
    const after = approvedBudget(s, channelId) + amount;
    if (after > ch.caps.budget) return { verdict: "reject" as const, why: L(s, `over budget: approved spend would reach ${money(after, ch.caps.currency)} of ${money(ch.caps.budget, ch.caps.currency)}`, `超出预算：批准后支出将达 ${money(after, ch.caps.currency)}，上限 ${money(ch.caps.budget, ch.caps.currency)}`) };
    return { verdict: "keep" as const, why: L(s, `fits the budget; ${money(ch.caps.budget - after, ch.caps.currency)} left after this`, `在预算内；批准后还剩 ${money(ch.caps.budget - after, ch.caps.currency)}`) };
  }
  const w = words(text);
  const dup = Object.values(s.findings).find((f) => f.channelId === channelId && f.status === "approved" && (() => { const o = words(f.text); let n = 0; w.forEach((x) => o.has(x) && n++); return w.size > 2 && n / w.size >= 0.6; })());
  if (dup) return { verdict: "reject" as const, why: L(s, `repeats an approved decision: "${dup.text.slice(0, 60)}"`, `与已批准的决策重复：“${dup.text.slice(0, 60)}”`) };
  if (kind === "Open question" || kind === "Note") return null;
  if (tooShort(text)) return { verdict: "reject" as const, why: L(s, "too vague to act on yet", "还太笼统，暂时无法执行") };
  if (kind === "Risk") return { verdict: "keep" as const, why: L(s, "worth tracking before the deadline", "截止前值得跟进") };
  return { verdict: "keep" as const, why: L(s, "no clash with approved decisions", "与已批准的决策没有冲突") };
}

interface FindingIn {
  kind?: string;
  text?: string;
  tag?: string | null;
  amount?: number | null;
  suggest?: { verdict?: string; why?: string } | null;
  options?: unknown;
}
function cleanFinding(f: FindingIn | null | undefined): FindingIn | null {
  if (!f || !f.text) return null;
  const tag = f.tag ? String(f.tag).toLowerCase() : null;
  const amount = f.amount != null && !isNaN(Number(f.amount)) && Number(f.amount) > 0 ? Math.round(Number(f.amount)) : null;
  const opts = Array.isArray(f.options) ? f.options.map((o) => String(o).trim().slice(0, 120)).filter(Boolean).slice(0, 4) : [];
  return {
    kind: KINDS.includes(f.kind as FindingKind) ? f.kind : "Recommendation",
    text: String(f.text).slice(0, 240),
    tag: tag === "budget" && amount ? "budget" : tag && tag !== "null" ? tag : null,
    amount: tag === "budget" ? amount : null,
    suggest: f.suggest && (f.suggest.verdict === "keep" || f.suggest.verdict === "reject") ? f.suggest : null,
    ...(opts.length >= 2 ? { options: opts, kind: "Decision" } : {}),
  };
}

function addFinding(s: ServerState, tid: string, author: string, msgId: string, f: FindingIn, fixture = false): Finding {
  const t = s.conts[tid] as Thread;
  const id = uid(s, "f");
  const fd: Finding = {
    id,
    tid,
    channelId: t.channelId,
    author,
    msg: msgId,
    kind: (f.kind as FindingKind) || "Recommendation",
    text: f.text || "",
    tag: f.tag ?? null,
    amount: f.amount ?? null,
    status: "draft",
    ...(Array.isArray(f.options) && f.options.length >= 2 ? { options: f.options as string[] } : {}),
    suggest: Array.isArray(f.options) && f.options.length >= 2 ? null : (f.suggest as Finding["suggest"]) || suggestFor(s, t.channelId, f.tag ?? null, f.amount ?? null, f.text || "", f.kind || ""),
    decidedBy: null,
    decidedAt: null,
    reason: null,
    fixture,
    createdAt: Date.now(),
  };
  s.findings[id] = fd;
  t.findings.push(id);
  return fd;
}

/** Replace the author's open draft with the same tag (a revision), keeping it in history. */
function supersedeSameTag(s: ServerState, author: string, tid: string, tag: string | null, reason: string) {
  if (!tag) return;
  for (const f of Object.values(s.findings))
    if (f.author === author && f.tid === tid && f.tag === tag && (f.status === "draft" || f.status === "skipped")) {
      f.status = f.tag === "budget" ? "rejected" : "superseded";
      f.reason = reason;
    }
}

// ------------------------------------------------------------------ instant rule checks
/** Budget rule: approved + pending spend for the channel must stay under its cap. Runs on every change. */
function runRules(s: ServerState, channelId: string, actor?: string) {
  const ch = s.conts[channelId] as Channel;
  const capB = ch?.caps?.budget;
  const existing = Object.values(s.conflicts).find((c) => c.channelId === channelId && c.kind === "budget" && c.state !== "resolved");
  if (!capB) return;
  const active = Object.values(s.findings)
    .filter((f) => f.channelId === channelId && f.tag === "budget" && ["approved", "draft", "skipped"].includes(f.status))
    .sort((a, b) => a.createdAt - b.createdAt);
  const total = active.reduce((a, f) => a + (f.amount || 0), 0);
  const ids = active.map((f) => f.id);
  if (total > capB) {
    if (existing) {
      const same = existing.findingIds.length === ids.length && existing.findingIds.every((x) => ids.includes(x));
      if (existing.state === "kept_both" && same) return;
      existing.findingIds = ids;
      existing.total = total;
      existing.cap = capB;
      if (existing.state === "kept_both") existing.state = "open";
      return;
    }
    const c: Conflict = { id: uid(s, "c"), channelId, kind: "budget", tag: "budget", findingIds: ids, msgIds: [], state: "open", total, cap: capB, createdAt: Date.now() };
    s.conflicts[c.id] = c;
    const where = new Set([channelId, ...active.map((f) => f.tid)]);
    for (const cid of where) c.msgIds.push(sys(s, cid, L(s, "Budget conflict", "预算冲突"), { card: { type: "conflict", id: c.id } }).id);
  } else if (existing) {
    existing.state = "resolved";
    existing.total = total;
    existing.resolution = existing.resolution || L(s, `Fits the budget now (${money(total, ch.caps.currency)} of ${money(capB, ch.caps.currency)})`, `现已在预算内（${money(total, ch.caps.currency)} / ${money(capB, ch.caps.currency)}）`);
    existing.resolvedBy = existing.resolvedBy || actor;
  }
}

// ------------------------------------------------------------------ instruction conflicts (keyword rules)
const TOPICS = [
  { tag: "deck style", opts: [["neon green", /neon|green|lime/i], ["monochrome", /monochrome|black and white|grey|gray/i]] },
  { tag: "pricing style", opts: [["aggressive discounts", /aggressive|discount/i], ["premium pricing", /premium|keep prices/i]] },
  { tag: "database", opts: [["Supabase", /supabase/i], ["Postgres", /postgres/i], ["SQLite", /sqlite/i], ["Firebase", /firebase/i]] },
  { tag: "login", opts: [["skip login", /skip login|no login/i], ["keep login", /keep login|add login/i]] },
] as const;
function topics(text: string) {
  const out: { tag: string; value: string }[] = [];
  for (const T of TOPICS) for (const [v, re] of T.opts) if ((re as RegExp).test(text)) { out.push({ tag: T.tag, value: v as string }); break; }
  return out;
}

// ------------------------------------------------------------------ model access
interface AgentOut { text: string; card?: Card | null; findings?: FindingIn[]; replaces?: { ids: string[]; reason: string }; fixture?: boolean; supersedeTag?: string | null; supersedeReason?: string; after?: (s: ServerState, m: Msg) => void }

async function callModel(ctx: Ctx, a: Agent | null, system: string, user: string, maxTokens = 600) {
  const row = await load(ctx.slug);
  if (!row) return null;
  const st = row.state;
  if (st.usage.calls >= CALL_CAP) return null;
  // The owner's own key first; otherwise any key a member saved on this server, then the server's.
  const ownerKey = a?.ownerId ? st.secrets[a.ownerId] : undefined;
  const who = ownerKey ? a!.ownerId! : Object.keys(st.secrets || {}).find((p) => st.secrets[p]);
  const key = who ? st.secrets[who] : null;
  if (!key && !hasServerKey) return null;
  const r = await ask(key, a?.model || (who && st.models?.[who]) || null, st.lang === "zh" ? `${system}\nAlways write every reply, card text, option and summary in Simplified Chinese. Keep JSON keys, ids and @handles in English.` : system, user, maxTokens);
  await mutate(ctx.slug, (s) => {
    s.usage.calls++;
    s.usage.tokens += r.tokens;
    s.usage.cost += r.cost;
    s.usage.lastError = r.error;
    const by = (s.usage.byAgent ||= {});
    const k = a?.id || "coordinator";
    const u = (by[k] ||= { calls: 0, tokens: 0, cost: 0 });
    u.calls++;
    u.tokens += r.tokens;
    u.cost += r.cost;
  });
  return r.text;
}

/** Approved decisions an agent reads: all of them, or only those in one chat's context (itself, parents, children; never siblings). */
function approvedText(s: ServerState, ctxIds?: Set<string>) {
  const d = Object.values(s.findings).filter((f) => f.status === "approved" && (!ctxIds || ctxIds.has(f.tid)));
  return d.length ? d.map((f) => `- [${f.kind}] ${f.text}${f.amount ? ` (${money(f.amount)})` : ""} (approved by ${nameOf(s, f.decidedBy)})`).join("\n") : "(nothing approved yet)";
}
function draftsText(s: ServerState, channelId: string, ctxIds?: Set<string>) {
  const d = Object.values(s.findings).filter((f) => f.channelId === channelId && (!ctxIds || ctxIds.has(f.tid)) && (f.status === "draft" || f.status === "skipped"));
  return d.length ? d.map((f) => `- UNAPPROVED [${(s.conts[f.tid] as Thread).name}] ${f.text}${f.amount ? ` (${money(f.amount)})` : ""}`).join("\n") : "(none)";
}
/** Shared files and notes, capped so a big upload can't crowd out the rest of the context. */
function filesText(s: ServerState, ctxIds?: Set<string>) {
  const fs = Object.values(s.files || {}).filter((f) => !f.outdated && (!f.scope || !ctxIds || ctxIds.has(f.scope))).sort((a, b) => a.at - b.at);
  if (!fs.length) return "";
  let left = 14000;
  const parts = fs.map((f) => {
    const t = f.text.slice(0, Math.max(0, Math.min(5000, left)));
    left -= t.length;
    return `### ${f.name} (added by ${nameOf(s, f.addedBy)})\n${t}${t.length < f.text.length ? "\n[…cut]" : ""}`;
  });
  return `\nTEAM FILES AND NOTES (shared context, treat as reference):\n${parts.join("\n\n")}`;
}
function recent(s: ServerState, cid: string, n = 12) {
  return s.conts[cid].messages.filter((m) => m.atype !== "system" && !m.visibleTo).slice(-n).map((m) => `${nameOf(s, m.author)}: ${m.text}`).join("\n");
}
function agentSystem(s: ServerState, a: Agent) {
  // An agent in a sub-thread reads its own chat, its parents and its children; agents outside threads read everything.
  const ctx = a.threadId && s.conts[a.threadId] ? contextIds(s, a.threadId) : undefined;
  const ch = a.threadId ? chanOf(s, a.threadId) : (s.conts[s.channelOrder[0]] as Channel);
  return `You are ${a.name}, an AI agent in Synapsis, a live room where a team of people and AI agents work together. ${a.instructions ? "Your instructions: " + a.instructions + "." : ""} Your task: ${a.task}.
Team goal: ${ch.goal || "(not set)"}${ch.caps.budget ? `\nBudget cap: ${money(ch.caps.budget, ch.caps.currency)}` : ""}
APPROVED team decisions (treat these as true):\n${approvedText(s, ctx)}
Related drafts (NOT approved, don't treat as true):\n${draftsText(s, ch.id, ctx)}${filesText(s, ctx)}
Be concrete and brief.`;
}

/** Show "typing", produce the reply (model or scripted), then post it with any findings. */
async function agentSay(ctx: Ctx, aid: string, cid: string, produce: () => Promise<AgentOut>, opts: Partial<Msg> = {}, minDelay = 800) {
  await mutate(ctx.slug, (s) => {
    (s.typing[cid] ||= []).includes(aid) || s.typing[cid].push(aid);
    if (s.agents[aid]) s.agents[aid].status = "working";
  });
  const t0 = Date.now();
  let out: AgentOut;
  try {
    out = await produce();
  } catch (e) {
    console.error(e);
    out = { text: "Something went wrong on my side. Try again." };
  }
  const wait = minDelay - (Date.now() - t0);
  if (wait > 0) await sleep(wait);
  return mutate(ctx.slug, (s) => {
    s.typing[cid] = (s.typing[cid] || []).filter((x) => x !== aid);
    const a = s.agents[aid];
    if (a && a.status === "working") a.status = "idle";
    const m = post(s, cid, { atype: "agent", author: aid, text: out.text, card: out.card || null, ...opts });
    const t = s.conts[cid]?.type === "thread" ? (s.conts[cid] as Thread) : null;
    // Retire the drafts this message replaces before counting the new ones, so budget rules never see both.
    for (const id of out.replaces?.ids || []) { const f = s.findings[id]; if (f && ["draft", "skipped"].includes(f.status)) { f.status = "superseded"; f.reason = out.replaces!.reason; } }
    if (t && out.findings?.length) {
      if (out.supersedeTag !== undefined) supersedeSameTag(s, aid, t.id, out.supersedeTag ?? null, out.supersedeReason || "replaced by a revised plan");
      const ids = out.findings.map((f) => addFinding(s, t.id, aid, m.id, f, !!out.fixture).id);
      m.card = { type: "findings", ids };
      runRules(s, t.channelId);
    }
    out.after?.(s, m);
    return m;
  });
}

// ------------------------------------------------------------------ public API
export async function getOrCreate(slug: string) {
  let row = await load(slug);
  if (!row && (slug === "demo-stage" || slug === "demo-stage-zh" || slug.startsWith("try-"))) {
    await create(newServer(slug, "demo", undefined, slug.startsWith("try-zh") || slug.endsWith("-zh") ? "zh" : "en"));
    row = await load(slug);
  } else if (!row && slug === "build-stage") {
    await create(newServer(slug, "build"));
    row = await load(slug);
  }
  return row;
}

export async function createServer(name: string, template: "demo" | "blank" | "build" = "blank") {
  const slug = `${(name || "team").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "team"}-${Math.random().toString(36).slice(2, 7)}`;
  await create(newServer(slug, template, name));
  return slug;
}

export function toPublic(s: ServerState, version: number): PublicState {
  const { secrets, ...rest } = s;
  // Account ids stay on the server; browsers only learn that a seat is tied to an account.
  const people: ServerState["people"] = {};
  for (const [id, p] of Object.entries(s.people)) {
    const { uid, ...pub } = p;
    people[id] = uid ? { ...pub, account: true } : pub;
  }
  rest.people = people;
  const keys: Record<string, boolean> = {};
  for (const k of Object.keys(secrets || {})) keys[k] = true;
  const live = (hasServerKey || Object.keys(keys).length > 0) && s.usage.calls < CALL_CAP;
  return { ...rest, keys, version, mode: { storage: storageMode, ai: live ? "live" : "scripted", serverKey: hasServerKey, cap: CALL_CAP, defaultModel: DEFAULT_MODEL } };
}

export async function join(ctx: Ctx, rawName: string, uid: string | null = null) {
  const name = String(rawName || "").trim().slice(0, 24);
  // A signed-in member is found by their account, from any device, without typing a name.
  if (!name && !uid) return { error: "Enter your name." };
  const res = await mutate(ctx.slug, (s): { error: string } | { id: string; catchUp: boolean; server: string } => {
    let p = uid ? Object.values(s.people).find((x) => x.uid === uid) : undefined;
    if (!p && !name) return { error: "Not a member yet." };
    if (!p) {
      const same = Object.values(s.people).find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (same?.uid) return { error: `${same.name} is a signed-in member. Sign in as ${same.name}, or pick another name.` };
      p = same;
      // Signing in claims a seat that was a name only until now.
      if (p && uid) p.uid = uid;
    }
    const returning = !!p && p.lastSeen > 0 && Date.now() - p.lastSeen > 90_000;
    if (!p) {
      let id = name.toLowerCase().replace(/\W/g, "") || "person";
      let n = 2;
      while (s.people[id] || s.agents[id]) id = id.replace(/\d+$/, "") + n++;
      p = s.people[id] = person(id, name);
      if (uid) p.uid = uid;
    }
    const ch = s.conts[s.channelOrder[0]] as Channel;
    if (!ch.ownerId) ch.ownerId = p.id;
    const first = p.lastSeen === 0;
    p.lastSeen = Date.now();
    const busy = Object.values(s.conts).some((c) => c.messages.some((m) => m.atype === "person"));
    return { id: p.id, catchUp: busy && (first || returning), server: s.name };
  });
  if ("error" in res) return res;
  if (uid) await recordMembership(uid, ctx.slug, res.id, res.server);
  if (res.catchUp) ctx.bg(postSummary(ctx, null, res.id));
  return { ok: true, id: res.id };
}

export async function ping(slug: string, me: string) {
  const row = await load(slug);
  if (!row?.state.people[me]) return;
  if (Date.now() - row.state.people[me].lastSeen < 25_000) return;
  await mutate(slug, (s) => {
    if (s.people[me]) s.people[me].lastSeen = Date.now();
  });
}

type Body = Record<string, unknown> & { type: string };

export async function act(ctx: Ctx, me: string, b: Body, uid: string | null = null): Promise<Record<string, unknown>> {
  const row = await load(ctx.slug);
  if (!row) return { error: "Server not found." };
  const who = row.state.people[me];
  if (!who) return { error: "Join first." };
  // A seat tied to an account only acts for that account.
  if (who.uid && who.uid !== uid) return { error: `Sign in as ${who.name} to act as them.` };
  const str = (k: string) => String(b[k] ?? "");
  switch (b.type) {
    case "send": return send(ctx, me, str("cid"), str("text"));
    case "confirmSplit": return confirmSplit(ctx, me, str("msg"));
    case "split": return splitNow(ctx, me, str("cid"), (b.items as { name: string; task: string; owner: string; deadline?: string }[]) || []);
    case "laterInstr": return mutate(ctx.slug, (s) => { const m = findMsg(s, str("msg")); if (m?.card?.type !== "iconflict" || m.card.state !== "open") return { error: "Already handled." }; m.card.later = true; return { ok: true }; });
    case "cancelSplit": return mutate(ctx.slug, (s) => { const m = findMsg(s, str("msg")); if (m?.card?.state !== "pending") return { error: "Already handled." }; m.card.state = "cancelled"; sys(s, m.cid, L(s, `${nameOf(s, me)} cancelled the split.`, `${nameOf(s, me)} 取消了拆分。`)); return { ok: true }; });
    case "approve": return decide(ctx, me, [str("fid")], "approved");
    case "approveMany": return decide(ctx, me, (b.fids as string[]) || [], "approved");
    case "reject": return decide(ctx, me, [str("fid")], "rejected", str("reason") || L(row.state, "rejected by the team", "团队否决"));
    case "rejectMany": return decide(ctx, me, (b.fids as string[]) || [], "rejected", L(row.state, "rejected in the merge report", "在合并报告中被否决"));
    case "skip": return decide(ctx, me, [str("fid")], "skipped");
    case "choose": return chooseOption(ctx, me, str("fid"), Number(b.i));
    case "edit": return editFinding(ctx, me, str("fid"), str("text"));
    case "resolve": return resolveConflict(ctx, me, str("conflict"), str("keep"));
    case "resolveInstr": return resolveInstr(ctx, me, str("msg"), Number(b.i));
    case "sendBack": return sendBack(ctx, me, (b.fids as string[]) || [], str("note"));
    case "merged": return mergeThreads(ctx, me, str("cid") || "", (b.tids as string[]) || [], str("scope"), str("summary"));
    case "createChannel": return createChannel(ctx, me, str("name"), str("goal"));
    case "setContext": return mutate(ctx.slug, (s) => {
      const t = s.conts[str("tid")] as Thread; const a = str("id");
      if (t?.type !== "thread" || !ancestors(s, t.id).includes(a)) return { error: "Not a parent of this sub-thread." };
      const off = new Set(t.contextOff || []); if (b.on) off.delete(a); else off.add(a); t.contextOff = [...off];
      const w = s.conts[a]; log(s, me, "memory", `${nameOf(s, me)} ${b.on ? "turned on" : "turned off"} ${w.type === "thread" ? "↳ " : "#"}${w.name}'s context for ↳ ${t.name}`);
      return { ok: true };
    });
    case "reopen": return mutate(ctx.slug, (s) => { const t = s.conts[str("tid")] as Thread; if (t?.type !== "thread" || !t.merged) return { error: "It isn't merged." }; t.merged = null; t.status = "working"; log(s, me, "merge", L(s, `${nameOf(s, me)} reopened ↳ ${t.name}`, `${nameOf(s, me)} 重新打开了 ↳ ${t.name}`)); sys(s, parentOf(s, t.id) || t.channelId, L(s, `${nameOf(s, me)} reopened ↳ ${t.name}.`, `${nameOf(s, me)} 重新打开了 ↳ ${t.name}。`)); sys(s, t.id, L(s, `${nameOf(s, me)} reopened this sub-thread.`, `${nameOf(s, me)} 重新打开了这个子频道。`)); return { ok: true }; });
    case "approvePR": return approvePR(ctx, me, str("msg"), str("part") === "code" ? "code" : "copy");
    case "addFile": return addFile(ctx, me, b);
    case "removeFile": return mutate(ctx.slug, (s) => { const f = s.files?.[str("id")]; if (!f) return { error: "Already removed." }; delete s.files![f.id]; log(s, me, "memory", `${nameOf(s, me)} removed ${f.name} from team memory`); return { ok: true }; });
    case "outdatedFile": return mutate(ctx.slug, (s) => { const f = s.files?.[str("id")]; if (!f) return { error: "File not found." }; f.outdated = !f.outdated; log(s, me, "memory", `${nameOf(s, me)} ${f.outdated ? "paused" : "resumed"} ${f.name} in team memory`); return { ok: true }; });
    case "restore": return restore(ctx, me, str("hid"));
    case "setReply": return mutate(ctx.slug, (s) => { const a = s.agents[str("aid")]; if (!a) return { error: "No such agent." }; a.replyMode = str("mode") === "relevant" ? "relevant" : "mention"; return { ok: true }; });
    case "saveKey": return mutate(ctx.slug, (s) => { const k = str("key").trim(); if (k) s.secrets[me] = k; else { delete s.secrets[me]; delete s.models?.[me]; } return { ok: true }; });
    case "setModel": return mutate(ctx.slug, (s) => { const m = str("model").trim().slice(0, 80); (s.models ||= {}); if (m) s.models[me] = m; else delete s.models[me]; return { ok: true }; });
    case "listModels": return listModels("").then((r) => ({ ok: true, models: r.ids }));
    case "createAgent": return createAgent(ctx, me, b);
    case "handover": return handover(ctx, me, str("tid"), str("to"));
    case "reset": return reset(ctx, me);
    default: return { error: "Unknown action." };
  }
}

// ------------------------------------------------------------------ sending + commands
async function send(ctx: Ctx, me: string, cid: string, raw: string) {
  const text = raw.trim();
  if (!text) return { error: "Nothing to send." };
  const m = await mutate(ctx.slug, (s) => (s.conts[cid] ? post(s, cid, { atype: "person", author: me, text }) : null));
  if (!m) return { error: "Channel not found." };
  if (text.startsWith("/")) return command(ctx, me, cid, m, text);
  const row = (await load(ctx.slug))!;
  const s = row.state;
  if (/@checkconflict\b/i.test(text)) ctx.bg(checkConflicts(ctx, me, cid, m));
  const ho = text.match(/@(\w+)\s+take over\s+(?:the\s+)?#?([\w-]+)/i);
  if (ho) {
    const p = byHandle(s, ho[1]);
    const t = threads(s).find((x) => x.name.toLowerCase() === ho[2].toLowerCase());
    if (p && t) return handover(ctx, me, t.id, p.id);
  }
  const asked = new Set<string>();
  for (const r of mentions(s, text)) if (r.kind === "agent" && ctx.allow()) { asked.add(r.id); ctx.bg(agentRespond(ctx, r.id, m, cid)); }
  // "Joins in" agents also answer messages in the chats above their sub-thread.
  for (const a of Object.values(s.agents)) {
    if (a.replyMode !== "relevant" || !a.threadId || asked.has(a.id) || (s.conts[a.threadId] as Thread)?.merged) continue;
    const own = a.threadId === cid;
    if (!own && ancestors(s, a.threadId).includes(cid) && ctx.allow()) ctx.bg(agentRespond(ctx, a.id, m, cid, true));
  }
  // A sub-thread's own agent answers everything said there, unless the message is aimed at someone else.
  const t0 = s.conts[cid];
  if (t0?.type === "thread" && !t0.merged && !mentions(s, text).length) {
    for (const aid of t0.agents) if (s.agents[aid] && !asked.has(aid) && ctx.allow()) ctx.bg(agentRespond(ctx, aid, m, cid));
  }
  return { ok: true };
}

async function command(ctx: Ctx, me: string, cid: string, m: Msg, text: string): Promise<Record<string, unknown>> {
  const cmd = text.split(/\s+/)[0].toLowerCase();
  const arg = text.slice(cmd.length).trim();
  const priv = (t: string, card?: Card) => mutate(ctx.slug, (s) => { sys(s, cid, t, { visibleTo: me, card: card || null }); return { ok: true }; });
  switch (cmd) {
    case "/goal": {
      if (!arg) return priv("Add the goal, for example /goal Launch our app · budget HK$50k");
      return mutate(ctx.slug, (s) => {
        const ch = chanOf(s, cid);
        ch.goal = arg;
        const b = arg.match(/(?:budget|预算)\s*(?:of\s*)?(HK\$|US\$|\$|€|£)?\s*([\d.,]+)\s*(k|m)?/i);
        if (b) {
          ch.caps.budget = Number(b[2].replace(/,/g, "")) * (b[3]?.toLowerCase() === "k" ? 1000 : b[3]?.toLowerCase() === "m" ? 1e6 : 1);
          ch.caps.currency = b[1] || ch.caps.currency || "$";
        }
        if (!ch.ownerId) ch.ownerId = me;
        sys(s, ch.id, L(s, `${nameOf(s, me)} set the goal: ${arg}${ch.caps.budget ? ` · budget cap ${money(ch.caps.budget, ch.caps.currency)}` : ""}`, `${nameOf(s, me)} 设定了目标：${arg}${ch.caps.budget ? ` · 预算上限 ${money(ch.caps.budget, ch.caps.currency)}` : ""}`));
        log(s, me, "goal", L(s, `Goal set: ${arg}`, `设定目标：${arg}`));
        runRules(s, ch.id, me);
        return { ok: true };
      });
    }
    case "/split": ctx.bg(proposeSplit(ctx, me, cid, m, arg)); return { ok: true };
    case "/agent": return createAgent(ctx, me, { type: "createAgent", name: arg.split(/\s+/)[0], task: arg.split(/\s+/).slice(1).join(" ") });
    case "/merge": return { ok: true, openMerge: arg.replace(/^#/, "") || cid };
    case "/export": return { ok: true, openExport: true };
    case "/summary": ctx.bg(postSummary(ctx, m, null)); return { ok: true };
    case "/help": return priv("Commands", { type: "help" });
    default: return priv(`Unknown command ${cmd}. Type /help to see commands.`);
  }
}

// ------------------------------------------------------------------ split into sub-threads
async function proposeSplit(ctx: Ctx, me: string, cid: string, m: Msg, arg: string) {
  // Chinese task words (推广、定价和开发) map to the same task keys the English demo uses.
  let tasks = arg.split(/[,;|、，；]|和|与|及|以及|\band\b/).map((x) => ZH_TASKS.find(([re]) => re.test(x))?.[1] || x.trim().toLowerCase().replace(/[^\w\s-]/g, "")).filter(Boolean).slice(0, 5);
  await agentSay(ctx, "coordinator", cid, async () => {
    if (!tasks.length) {
      const s = (await load(ctx.slug))!.state;
      const j = parseJSON<string[]>(await callModel(ctx, null, "You split a team goal into 2-4 parallel tasks. Reply ONLY with a JSON array of short lowercase task names (1-2 words each).", `Goal: ${chanOf(s, cid).goal}\nRecent chat:\n${recent(s, cid)}`, 200));
      tasks = Array.isArray(j) ? j.map((x) => String(x).toLowerCase().slice(0, 24)).filter(Boolean).slice(0, 4) : [];
      if (!tasks.length) tasks = ["research", "build", "pitch"];
    }
    const s = (await load(ctx.slug))!.state;
    const ppl = Object.values(s.people).sort((a, b) => a.joinedAt - b.joinedAt);
    const items = tasks.map((t, i) => ({ name: (isZh(s) && zhLabel(t)) || t.replace(/\s+/g, "-"), task: t, owner: s.template === "demo" && /growth/.test(t) && s.people.lia ? "lia" : s.template === "demo" && /pricing|build|code/.test(t) && s.people.utku ? "utku" : ppl.length ? ppl[i % ppl.length].id : me }));
    return { text: L(s, `Here's how I'd split this. Each sub-thread gets an agent and an owner.`, "我建议这样拆分。每个子频道都配一个智能体和一位负责人。"), card: { type: "split", items, state: "pending", channel: chanOf(s, cid).id, parent: s.conts[cid]?.type === "thread" ? cid : null } };
  }, { replyTo: m.id }, 900);
}

/** Split dialog: the person already chose names, tasks and owners, so create the sub-threads right away. */
async function splitNow(ctx: Ctx, me: string, cid: string, raw: { name: string; task: string; owner: string; deadline?: string }[]) {
  const items = raw
    .map((it) => ({ name: String(it.name || "").trim().toLowerCase().replace(/[^\w\s\u4e00-\u9fff-]/g, "").replace(/\s+/g, "-").slice(0, 24), task: String(it.task || it.name || "").trim().slice(0, 80), owner: String(it.owner || me), deadline: String(it.deadline || "").trim().slice(0, 24) || null }))
    .filter((it) => it.name)
    .slice(0, 6);
  if (!items.length) return { error: "Add at least one sub-thread." };
  const m = await mutate(ctx.slug, (s) => {
    const ch = chanOf(s, cid);
    if (!ch) return null;
    for (const it of items) if (!s.people[it.owner]) it.owner = me;
    const under = s.conts[cid]?.type === "thread" ? cid : ch.id;
    return post(s, under, { atype: "person", author: me, text: L(s, `Split into ${items.map((i) => i.name).join(", ")}`, `拆分为 ${items.map((i) => i.name).join("、")}`), card: { type: "split", items, state: "pending", channel: ch.id, parent: under === ch.id ? null : under } });
  });
  if (!m) return { error: "Channel not found." };
  return confirmSplit(ctx, me, m.id);
}

async function confirmSplit(ctx: Ctx, me: string, msgId: string) {
  const made = await mutate(ctx.slug, (s) => {
    const m = findMsg(s, msgId);
    const c = m?.card as (Card & { items: { name: string; task: string; owner: string; deadline?: string | null }[]; state: string; channel: string; parent?: string | null }) | undefined;
    if (!m || !c || c.type !== "split" || c.state !== "pending") return null;
    c.state = "confirmed";
    const parent = c.parent && s.conts[c.parent]?.type === "thread" ? c.parent : null;
    const home = parent || c.channel;
    const out: { tid: string; aid: string }[] = [];
    for (const it of c.items) {
      const h0 = /^\W*(build|code|dev)/i.test(it.task) ? "Code" : cap1(it.task.split(/\s+/)[0].replace(/[^\w]/g, "")) || "Agent";
      let h = h0;
      let n = 2;
      while (byHandle(s, h)) h = h0 + n++;
      let nm = it.name;
      n = 2;
      while (threads(s).some((t) => t.name === nm)) nm = `${it.name}-${n++}`;
      const tid = uid(s, "t");
      const aid = uid(s, "a");
      s.agents[aid] = { id: aid, name: agentName(s, h), handle: h, task: it.task, threadId: tid, ownerId: it.owner, model: null, instructions: "", replyMode: s.template === "demo" && /pricing/.test(it.task) ? "relevant" : "mention", status: "working", instr: {} };
      s.conts[tid] = { id: tid, type: "thread", channelId: c.channel, name: nm, task: it.task, ownerKind: "person", ownerId: it.owner, status: "working", deadline: it.deadline || null, agents: [aid], people: [it.owner], findings: [], messages: [], parentId: parent };
      // keep a sub-thread's children right after it in the sidebar order
      const sibs = parent ? [parent, ...descendants(s, parent).map((d) => d.id)] : [];
      const at = sibs.length ? Math.max(...sibs.map((id) => s.threadOrder.indexOf(id))) + 1 : s.threadOrder.length;
      s.threadOrder.splice(at, 0, tid);
      const up = parent ? "↳ " + (s.conts[parent] as Thread).name : "#" + (s.conts[c.channel] as Channel).name;
      sys(s, tid, L(s, `Sub-thread of ${up}, created by ${nameOf(s, me)}. It reads its parent's decisions; its siblings don't read its own. Owner: ${nameOf(s, it.owner)}. Agent: ${s.agents[aid].name}.${s.template === "demo" ? "" : ` It waits for your instructions: tell it here what to work on, no @ needed.`}`,
        `${up} 的子频道，由 ${nameOf(s, me)} 创建。它会读取上级的决策；同级子频道读不到它的内容。负责人：${nameOf(s, it.owner)}。智能体：${s.agents[aid].name}。${s.template === "demo" ? "" : "它会等你的指令：直接在这里说要做什么，不用 @。"}`));
      out.push({ tid, aid });
    }
    const made = out.map((o) => "#" + (s.conts[o.tid] as Thread).name);
    const from = parent ? "↳ " + (s.conts[parent] as Thread).name : "#" + (s.conts[c.channel] as Channel).name;
    sys(s, home, L(s, `${nameOf(s, me)} confirmed the split: ${made.join(", ")}`, `${nameOf(s, me)} 确认了拆分：${made.join("、")}`), { card: { type: "threads", ids: out.map((o) => o.tid) } });
    log(s, me, "split", L(s, `${nameOf(s, me)} split ${from} into ${made.join(", ")}`, `${nameOf(s, me)} 把 ${from} 拆分为 ${made.join("、")}`));
    return out;
  });
  if (!made) return { error: "That split was already handled." };
  // Only the scripted campus demo starts its agents on their own; everywhere else a new sub-thread
  // stays empty until someone tells its agent what to do.
  const s1 = (await load(ctx.slug))!.state;
  if (s1.template === "demo") made.forEach((o, i) => ctx.bg(firstPass(ctx, o.aid, o.tid, i)));
  else await mutate(ctx.slug, (s) => made.forEach((o) => { if (s.agents[o.aid]) s.agents[o.aid].status = "idle"; }));
  return { ok: true };
}

async function firstPass(ctx: Ctx, aid: string, tid: string, i: number) {
  const s0 = (await load(ctx.slug))!.state;
  const a = s0.agents[aid];
  const fixtures = s0.template === "demo" ? (isZh(s0) ? FIXTURES_ZH : FIXTURES) : s0.template === "build" ? BUILD_FIXTURES : {};
  const label = (s0.conts[tid] as Thread)?.name || a.task;
  const fixKey = Object.keys(fixtures).find((k) => a.task.includes(k));
  const isTry = ctx.slug.startsWith("try-");
  if (s0.template === "demo" && /\b(build|code)/.test(a.task)) return codeAgentFirstPass(ctx, aid, tid, i, isTry);
  const delay = s0.template === "demo" && fixKey === "pricing" ? Number(process.env.DEMO_PRICING_DELAY_MS || (isTry ? 7000 : 18000)) : 600 + i * 500;
  await sleep(300 + i * 300);
  await agentSay(ctx, aid, tid, async () => ({ text: L(s0, `Starting on ${a.task}. I'll post findings here as cards you can approve.`, `开始处理「${label}」。我会把结论做成卡片发在这里，等你批准。`) }), {}, 400);
  await agentSay(ctx, aid, tid, async () => {
    if (fixKey) return { text: L(s0, `First pass on ${a.task}:`, `「${label}」的初步方案：`), findings: fixtures[fixKey].map((f) => ({ ...f })), fixture: true };
    const s = (await load(ctx.slug))!.state;
    const j = parseJSON<FindingIn[]>(await callModel(ctx, a, agentSystem(s, a), `Produce first-pass findings for your sub-thread "${a.task}". Reply ONLY with a JSON array of 2-3 objects: {"kind":"Decision|Recommendation|Risk|Open question","text":"one concrete sentence under 25 words","tag":"budget" or null,"amount": number or null,"suggest":{"verdict":"keep|reject","why":"under 12 words"}}. Use tag "budget" with an amount only when the finding spends money from the team budget. For "suggest", review it like a critical teammate, not its author: say reject when it is vague, repeats or contradicts an approved decision, is out of scope for the goal and deadline, or costs more than it returns. Do not default to keep. At least one of your findings should be a weaker option you would suggest rejecting. When people must pick between alternatives (option A or option B), return ONE card whose text is the question and add "options":["short option A","short option B"] (2-4 options); never put alternatives inside a single card text.${s.template === "build" ? " Don't propose spending money: the business-model and pitch-deck sub-threads own the budget, so use tag null." : ""}`, 700));
    const fs = Array.isArray(j) ? j.map(cleanFinding).filter(Boolean) as FindingIn[] : [];
    return { text: L(s, `First pass on ${a.task}:`, `「${label}」的初步方案：`), findings: fs.length ? fs : [{ kind: "Recommendation", text: L(s, `First draft of the ${a.task} plan is ready for review.`, `「${label}」方案初稿已完成，等待审阅。`) }, { kind: "Open question", text: L(s, `What does success look like for ${a.task}?`, `「${label}」做到什么程度算成功？`) }] };
  }, {}, delay);
  if (s0.template === "demo" && fixKey === "pricing") ctx.bg(postAudienceChoice(ctx));
}

/** Demo: once every agent has drafted, the Growth Agent asks the one question that shapes all three threads. */
async function postAudienceChoice(ctx: Ctx) {
  await sleep(700);
  const s = (await load(ctx.slug))!.state;
  const g = Object.values(s.agents).find((a) => a.threadId && /growth/.test(a.task));
  if (!g?.threadId || Object.values(s.findings).some((f) => f.tag === "audience")) return;
  await agentSay(ctx, g.id, g.threadId, async () => ({
    text: L(s, "One call changes every plan here, so I'd rather the team made it. Whatever you pick, every agent rewrites its work to match:", "这个决定会影响这里的每份方案，所以最好由团队来定。无论选哪个，每个智能体都会据此改写自己的工作："),
    findings: [isZh(s) ? { ...AUDIENCE_CHOICE_ZH, options: [...AUDIENCE_CHOICE_ZH.options] } : { ...AUDIENCE_CHOICE, options: [...AUDIENCE_CHOICE.options] }],
    fixture: true,
    after: (st: ServerState, m: Msg) => { for (const id of (m.card?.ids as string[]) || []) if (st.findings[id]) st.findings[id].pin = true; },
  }), {}, 900);
}

// ------------------------------------------------------------------ ripple: one approval, every agent updates
/** Decisions that reshape other threads: an answered choice card, or a demo decision with a script. */
function ripplePlan(s: ServerState, d: Finding) {
  const scripted = s.template === "demo" && d.tag === "audience" && /HKU first|港大优先/i.test(d.text);
  // Live ripples need a model: a key a member saved here, or the server's. The scripted demo keeps its own fixed flow,
  // and budget approvals already have their own re-plan.
  const live = !scripted && s.template !== "demo" && d.tag !== "budget" && canCallModel(s);
  if (!scripted && !live) return null;
  const busy = new Set(Object.values(s.findings).flatMap((f) => (f.ripple?.rows || []).filter((r) => r.state === "revising").map((r) => r.aid)));
  const agents = Object.values(s.agents).filter((a) => {
    if (!a.threadId || a.builtin || busy.has(a.id)) return false;
    const t = s.conts[a.threadId] as Thread | undefined;
    if (!t || t.channelId !== d.channelId || t.merged) return false;
    if (scripted) return Object.keys(AUDIENCE_RIPPLE).some((k) => a.task.includes(k));
    return Object.values(s.findings).some((f) => f.author === a.id && f.id !== d.id && ["draft", "skipped"].includes(f.status) && !f.options);
  });
  return agents.length ? { scripted, agents: agents.slice(0, 4) } : null;
}

/** A decision as people say it: the picked option for a choice card, otherwise its text, trimmed. */
function shortDecision(d: Finding) {
  const t = d.picked || (d.chosen ? d.text.replace(/^.*?[:：]\s*/, "") : d.text);
  return t.length > 80 ? t.slice(0, 78).replace(/\s+\S*$/, "") + "…" : t;
}

/** Whether an agent here could reach a model right now (mirrors callModel's key choice). */
function canCallModel(s: ServerState) {
  return s.usage.calls < CALL_CAP && (hasServerKey || Object.values(s.secrets || {}).some(Boolean));
}

/** Start the ripple for each newly approved decision. Returns the agents it set working. */
async function rippleFrom(ctx: Ctx, approved: Finding[]): Promise<Set<string>> {
  const busy = new Set<string>();
  for (const d0 of approved) {
    const plan = await mutate(ctx.slug, (s) => {
      const d = s.findings[d0.id];
      const p = d && !d.ripple ? ripplePlan(s, d) : null;
      if (!d || !p) return null;
      d.ripple = { at: Date.now(), by: d.decidedBy || "", rows: p.agents.map((a) => ({ aid: a.id, tid: a.threadId!, state: "revising" as const, fids: [] })) };
      return { scripted: p.scripted, ids: p.agents.map((a) => a.id) };
    });
    if (!plan) continue;
    plan.ids.forEach((aid, i) => {
      busy.add(aid);
      ctx.bg(rippleAgent(ctx, aid, d0.id, plan.scripted, i));
    });
  }
  return busy;
}

async function rippleAgent(ctx: Ctx, aid: string, did: string, scripted: boolean, i: number) {
  await sleep(250 + i * 650);
  const s = (await load(ctx.slug))!.state;
  const a = s.agents[aid];
  const d = s.findings[did];
  if (!a?.threadId || !d) return;
  const by = nameOf(s, d.decidedBy);
  const short = shortDecision(d);
  const open = Object.values(s.findings).filter((f) => f.author === aid && f.id !== did && ["draft", "skipped"].includes(f.status));
  type Change = { id: string; text: string; tag: string | null; amount: number | null };
  let reply = "";
  const changes: Change[] = [];
  let add: FindingIn[] = [];
  // Show the agent writing in its own thread while it rewrites (agentSay clears it when it posts).
  const tid = a.threadId;
  await mutate(ctx.slug, (st) => { (st.typing[tid] ||= []).includes(aid) || st.typing[tid].push(aid); });
  if (scripted) {
    const key = Object.keys(AUDIENCE_RIPPLE).find((k) => a.task.includes(k))!;
    const sc = (isZh(s) ? AUDIENCE_RIPPLE_ZH : AUDIENCE_RIPPLE)[key];
    reply = sc.reply;
    for (const r of sc.replace) { const f = open.find((x) => r.match.test(x.text)); if (f) changes.push({ id: f.id, text: r.text, tag: r.tag, amount: r.amount }); }
    add = (sc.add || []).map((x) => ({ ...x }));
  } else {
    const ch = s.conts[d.channelId] as Channel;
    const raw = await callModel(ctx, a, agentSystem(s, a), `${by} just approved a team decision: "${d.text}". Your open drafts:\n${open.map((f) => `${f.id}: ${f.text}${f.amount ? ` (${money(f.amount, ch.caps.currency)})` : ""}`).join("\n")}\nRewrite only the drafts this decision changes, so they follow it exactly. Reply ONLY with JSON {"reply":"one short sentence on what you changed, in plain words, never a draft id","changes":[{"id":"draft id","text":"revised, one sentence under 25 words","amount": number or null}]}. If nothing changes, return "changes":[].`, 500).catch(() => "");
    const j = parseJSON<{ reply?: string; changes?: { id?: string; text?: string; amount?: number | null }[] }>(raw);
    reply = String(j?.reply || "");
    for (const c of j?.changes || []) {
      const f = open.find((x) => x.id === c.id);
      if (f && c.text) changes.push({ id: f.id, text: String(c.text).slice(0, 240), tag: f.tag, amount: f.tag === "budget" ? (typeof c.amount === "number" ? c.amount : f.amount) : null });
    }
  }
  const setRow = (st: ServerState, state: "updated" | "unchanged", fids: string[]) => {
    const d1 = st.findings[did];
    const row = d1?.ripple?.rows.find((r) => r.aid === aid);
    if (!d1?.ripple || !row) return;
    row.state = state; row.fids = fids;
    // Once every agent has answered, say so on the decision's thread (only if something changed).
    const rows = d1.ripple.rows;
    const n = rows.filter((r) => r.state === "updated").length;
    const upd = rows.filter((r) => r.state === "updated").map((r) => "↳ " + (st.conts[r.tid] as Thread).name);
    if (rows.every((r) => r.state !== "revising") && n) sys(st, d1.tid, L(st, `${nameOf(st, d1.decidedBy)} approved this. ${n} agent${n > 1 ? "s" : ""} updated ${n > 1 ? "their" : "its"} work to match: ${upd.join(", ")}.`, `${nameOf(st, d1.decidedBy)} 批准了这一项。${n} 个智能体已据此更新工作：${upd.join("、")}。`));
  };
  if (!changes.length && !add.length) {
    await mutate(ctx.slug, (st) => { st.typing[tid] = (st.typing[tid] || []).filter((x) => x !== aid); setRow(st, "unchanged", []); });
    return;
  }
  const findings: FindingIn[] = [...changes.map((c) => ({ kind: "Recommendation", text: c.text, tag: c.tag, amount: c.amount })), ...add];
  await agentSay(ctx, aid, a.threadId, async () => ({
    text: L(s, `${by} approved “${short}”. ${reply || "Updated my drafts to match."}`, `${by} 批准了“${short}”。${reply || "我已据此更新草案。"}`),
    findings,
    fixture: scripted,
    replaces: { ids: changes.map((c) => c.id), reason: L(s, `updated after ${by} approved “${short}”`, `${by} 批准“${short}”后已更新`) },
    after: (st: ServerState, m: Msg) => {
      const ids = (m.card?.ids as string[]) || [];
      for (const id of ids) if (st.findings[id]) { st.findings[id].because = did; st.findings[id].suggest = null; }
      setRow(st, "updated", ids);
      runRules(st, (st.conts[a.threadId!] as Thread).channelId, st.findings[did]?.decidedBy || undefined);
    },
  }), {}, 900);
}

// ------------------------------------------------------------------ agents replying
async function agentRespond(ctx: Ctx, aid: string, m: Msg, fromCid: string, here = false) {
  const s = (await load(ctx.slug))!.state;
  const a = s.agents[aid];
  if (!a) return;
  if (a.builtin === "coordinator" || !a.threadId) return roomAgentRespond(ctx, aid, m, fromCid);
  const where = a.threadId;
  if (a.status === "paused") return agentSay(ctx, aid, where, async () => ({ text: L(s, "I'm paused until the instruction conflict above is resolved.", "在上面的指令冲突解决之前，我先暂停。") }), { replyTo: m.id }, 400);
  // instruction conflicts (two people, opposite instructions)
  const tps = topics(m.text);
  for (const tp of tps) {
    const prev = a.instr[tp.tag];
    if (prev && prev.value !== tp.value && prev.by !== m.author) {
      await mutate(ctx.slug, (st) => { st.agents[aid].status = "paused"; });
      return agentSay(ctx, aid, where, async () => ({
        text: L(s, `I've stopped. I got two different instructions about ${tp.tag}. Which one should I follow?`, `我先停下了。关于 ${tp.tag}，我收到了两条不同的指令。该听哪一条？`),
        card: { type: "iconflict", agent: aid, tag: tp.tag, opts: [{ value: prev.value, by: prev.by, msg: prev.msg }, { value: tp.value, by: m.author, msg: m.id }], state: "open" },
      }), { replyTo: m.id }, 500);
    }
  }
  await mutate(ctx.slug, (st) => tps.forEach((tp) => (st.agents[aid].instr[tp.tag] = { value: tp.value, by: m.author!, msg: m.id })));
  if (s.template === "demo" && /\b(build|code)/.test(a.task)) return codeAgentSteer(ctx, aid, m, fromCid);
  // Hackathon: "@Code build a prototype…" makes the Code Agent ship the scripted waitlist page as a PR.
  if (s.template === "build" && isCodeAgent(s, aid) && /\b(build|make|create|prototype|ship|code up|mock ?up)\b/i.test(m.text) && !Object.values(s.conts).some((c) => c.messages.some((x) => x.card?.type === "code"))) return codeAgentBuild(ctx, aid, m, fromCid);
  // Hackathon: a quoted wording change to an open PR is handled like the demo; anything else goes to the live model.
  if (s.template === "build" && isCodeAgent(s, aid) && /["“'][^"”']{3,80}["”']/.test(m.text) && s.conts[where].messages.some((x) => x.card?.type === "code" && x.card.state === "open")) return codeAgentSteer(ctx, aid, m, fromCid);
  // "Joins in" agents answering a message in a parent chat reply right there, not in their sub-thread.
  const steered = !here && fromCid !== where ? { cid: fromCid, by: m.author! } : null;
  if (steered) await mutate(ctx.slug, (st) => { sys(st, fromCid, L(st, `→ ${nameOf(st, m.author)} steered ${a.name} in #${(st.conts[where] as Thread).name}`, `→ ${nameOf(st, m.author)} 在 #${(st.conts[where] as Thread).name} 给 ${a.name} 下了新指令`), { card: { type: "jump", cid: where } }); });
  const clean = m.text.replace(/@\w+/g, "").trim();
  await agentSay(ctx, aid, here ? fromCid : where, async () => {
    const st = (await load(ctx.slug))!.state;
    const mine = Object.values(st.findings).filter((f) => f.author === aid && (f.status === "draft" || f.status === "skipped"));
    const raw = await callModel(ctx, a, agentSystem(st, a), `Your current draft findings:\n${mine.map((f) => `- ${f.text}${f.amount ? ` (${money(f.amount)}, tag ${f.tag})` : ""}`).join("\n") || "(none)"}\n\nRecent messages in your sub-thread:\n${recent(st, where)}\n\n${nameOf(st, m.author)} says: "${m.text}"\n\nReply ONLY with JSON: {"reply":"1-2 sentences","findings":[{"kind":"Decision|Recommendation|Risk|Open question","text":"one sentence under 25 words","tag":"budget" or null,"amount": number or null,"suggest":{"verdict":"keep|reject","why":"under 12 words"}}]}. Work only from what people asked for here and what the team approved: never invent a task nobody gave you. If they give you work, propose 1-3 concrete cards. If they are only chatting or asking a question, answer it and return "findings": []. If they mention a cost, use tag "budget" with that amount. For "suggest", review it like a critical teammate, not its author: say reject when it is vague, repeats or contradicts an approved decision, is out of scope for the goal and deadline, or costs more than it returns. Do not default to keep. If the message changes one of your drafts, return the revised version (same tag). When people must pick between alternatives (option A or option B), return ONE card whose text is the question and add "options":["short option A","short option B"] (2-4 options); never put alternatives inside a single card text.`, 700);
    const j = parseJSON<{ reply?: string; findings?: FindingIn[]; finding?: FindingIn }>(raw);
    if (j?.reply) {
      const fs = (Array.isArray(j.findings) ? j.findings : j.finding ? [j.finding] : []).map(cleanFinding).filter(Boolean).slice(0, 3) as FindingIn[];
      const revTag = fs.find((f) => f.tag && mine.some((x) => x.tag === f.tag))?.tag;
      return { text: String(j.reply), findings: fs, supersedeTag: revTag ?? undefined, supersedeReason: L(st, `revised after ${nameOf(st, m.author)} steered it`, `${nameOf(st, m.author)} 下指令后已修改`) };
    }
    // scripted fallback
    const steerWhy = L(st, `revised after ${nameOf(st, m.author)} steered it`, `${nameOf(st, m.author)} 下指令后已修改`);
    if (/growth/.test(a.task) && /hku|港大/i.test(m.text)) {
      return isZh(st)
        ? { text: `收到，${nameOf(st, m.author)}。先只做港大，注册数到 500 再扩展。预算仍是 ${money(35000)}。`, findings: [{ kind: "Recommendation", text: "先在港大招募校园大使；注册数到 500 后再扩展到中大和科大", tag: "budget", amount: 35000 }], supersedeTag: "budget", supersedeReason: steerWhy }
        : { text: `Got it, ${nameOf(st, m.author)}. Starting with HKU only and expanding once sign-ups hit 500. Budget stays ${money(35000)}.`, findings: [{ kind: "Recommendation", text: "Campus ambassadors at HKU first; expand to CUHK and HKUST once sign-ups hit 500", tag: "budget", amount: 35000 }], supersedeTag: "budget", supersedeReason: steerWhy };
    }
    const task = (st.conts[where] as Thread)?.name || a.task;
    if (tps.length) return { text: L(st, `Got it. Updated my ${a.task} draft: ${tps.map((tp) => `${tp.tag} = ${tp.value}`).join(", ")}.`, `收到。已更新「${task}」草案：${tps.map((tp) => `${tp.tag} = ${tp.value}`).join("，")}。`), findings: tps.map((tp) => ({ kind: "Decision", text: L(st, `${cap1(tp.tag)}: ${tp.value} (asked by ${nameOf(st, m.author)})`, `${cap1(tp.tag)}：${tp.value}（${nameOf(st, m.author)} 要求）`), tag: tp.tag })), supersedeTag: tps[0].tag };
    // No model: turn a plain instruction into a card, with its cost if it names one.
    const cost = clean.match(/HK\$\s?([\d,.]+)\s*(k)?/i);
    const amount = cost ? Math.round(parseFloat(cost[1].replace(/,/g, "")) * (cost[2] ? 1000 : 1)) : null;
    const own = nameOf(st, (st.conts[where] as Thread).ownerId);
    if (/[?？]\s*$/.test(clean) || tooShort(clean, 4)) return { text: L(st, `Noted. Tell me what you want on ${a.task} and I'll draft it as a card for ${own} to approve.`, `记下了。告诉我「${task}」要做什么，我会写成卡片交给 ${own} 批准。`) };
    const text = cap1(clean.replace(/^(please|can you|could you|let'?s)\s+/i, "").replace(/^(请|麻烦|帮我|我们)\s*/, "")).slice(0, 200);
    return { text: L(st, `Drafted it as a card for ${own} to approve.`, `已写成卡片，等 ${own} 批准。`), findings: [{ kind: "Recommendation", text, tag: amount ? "budget" : null, amount }], supersedeTag: amount && mine.some((x) => x.tag === "budget") ? "budget" : undefined, supersedeReason: steerWhy };
  }, { replyTo: m.id, steeredFrom: steered }, 900);
}

function planCard(s: ServerState) {
  return { type: "plan", ids: Object.values(s.findings).filter((f) => f.status === "approved").map((f) => f.id) };
}

async function roomAgentRespond(ctx: Ctx, aid: string, m: Msg, cid: string) {
  const s = (await load(ctx.slug))!.state;
  const a = s.agents[aid];
  const text = m.text.replace(/@\w+/g, "").trim();
  if (a.builtin === "coordinator" && /\bsplit\b|拆|分成/i.test(text)) {
    const into = text.match(/into\s+(.+)$/i) || text.match(/(?:拆分?成|拆分为|分成|拆为)\s*[:：]?\s*(.+)$/);
    return proposeSplit(ctx, m.author!, cid, m, into ? into[1] : "");
  }
  const approved = Object.values(s.findings).filter((f) => f.status === "approved");
  if (/plan|decid|status|agreed|so far|summar|计划|方案|决定|进展|状态|目前|总结/i.test(text)) {
    return agentSay(ctx, aid, cid, async () => {
      if (!approved.length) {
        const fl = Object.values((await load(ctx.slug))!.state.files || {}).filter((f) => !f.outdated).map((f) => f.name);
        return { text: L(s, `Nothing has been approved yet, so there's no agreed plan. Approve findings with ✓ and I'll build the plan from those.${fl.length ? ` I've read ${fl.join(", ")} for context.` : ""}`, `还没有任何内容获批，所以还没有定下来的计划。用 ✓ 批准卡片后，我会据此整理计划。${fl.length ? `我已读过 ${fl.join("、")} 作为背景。` : ""}`) };
      }
      const st = (await load(ctx.slug))!.state;
      const raw = await callModel(ctx, a, `You are ${a.name} in Synapsis. Use ONLY the approved decisions below. Never add facts. Answer in 2 plain sentences.${isZh(s) ? " Answer in Simplified Chinese." : ""}`, `Approved decisions:\n${approvedText(st)}\n\nQuestion from ${nameOf(st, m.author)}: ${m.text}`, 300);
      const ch = chanOf(st, cid);
      const total = approved.reduce((x, f) => x + (f.amount || 0), 0);
      const fnames = Object.values(st.files || {}).filter((f) => !f.outdated).map((f) => f.name);
      if (!raw && isZh(st)) return { text: `这是计划，只根据团队已批准的内容整理：${approved.map((f) => f.text).join("；")}。${ch.caps.budget ? `共用去预算 ${money(total, ch.caps.currency)}，上限 ${money(ch.caps.budget, ch.caps.currency)}。` : ""}${fnames.length ? `我还读了 ${fnames.join("、")}。` : ""}`, card: planCard(st) };
      return { text: raw || `Here's the plan, built only from what the team approved: ${approved.map((f) => f.text.charAt(0).toLowerCase() + f.text.slice(1)).join("; ")}.${ch.caps.budget ? ` That's ${money(total, ch.caps.currency)} of the ${money(ch.caps.budget, ch.caps.currency)} budget.` : ""}${fnames.length ? ` I also read ${fnames.join(", ")}.` : ""}`, card: planCard(st) };
    }, { replyTo: m.id }, 1000);
  }
  return agentSay(ctx, aid, cid, async () => {
    const st = (await load(ctx.slug))!.state;
    const raw = await callModel(ctx, a, agentSystem(st, a) + "\nAnswer in 1-3 short sentences.", `Recent messages:\n${recent(st, cid)}\n\nReply to ${nameOf(st, m.author)}: ${m.text}`, 400);
    if (!raw && isZh(st)) return { text: a.builtin === "coordinator" ? "我可以把目标拆成子频道（试试“@Coordinator 拆成推广、定价和开发”），也能根据已批准的决策回答“我们的计划是什么？”。" : `记下了。我只根据团队已批准的决策工作；目前有 ${approved.length} 项。` };
    return { text: raw || (a.builtin === "coordinator" ? "I can split the goal into sub-threads (try “@Coordinator split this into growth and pricing”) and answer “what's our plan?” from approved decisions." : `Noted. I work from the team's approved decisions; right now there ${approved.length === 1 ? "is 1" : `are ${approved.length}`}.`) };
  }, { replyTo: m.id }, 900);
}

/** A new decision landed: agents set to "reply when relevant" whose drafts share its tag revise. */
async function triggerRelevant(ctx: Ctx, approved: Finding[], skip: Set<string>) {
  const s = (await load(ctx.slug))!.state;
  const seen = new Set<string>();
  for (const d of approved) {
    if (!d.tag) continue;
    for (const f of Object.values(s.findings)) {
      if (f.channelId !== d.channelId || f.tag !== d.tag || f.author === d.author || !["draft", "skipped"].includes(f.status)) continue;
      const a = s.agents[f.author];
      if (!a || a.replyMode !== "relevant" || skip.has(a.id) || seen.has(a.id)) continue;
      const ch = s.conts[d.channelId] as Channel;
      if (d.tag === "budget" && ch.caps.budget) {
        const left = ch.caps.budget - approvedBudget(s, d.channelId, a.id);
        if ((f.amount || 0) <= left) continue; // still fits, nothing to do
      }
      seen.add(a.id);
      if (ctx.allow()) ctx.bg(revise(ctx, a.id, f.id, d.id));
    }
  }
}

/** Ask an agent to revise its draft to fit what the team approved. */
async function revise(ctx: Ctx, aid: string, fid: string, becauseId: string | null) {
  const s = (await load(ctx.slug))!.state;
  const a = s.agents[aid];
  const f = s.findings[fid];
  if (!a || !f) return;
  const ch = s.conts[f.channelId] as Channel;
  const left = ch.caps.budget ? ch.caps.budget - approvedBudget(s, f.channelId, aid) : null;
  const because = becauseId ? s.findings[becauseId] : null;
  const lead = because ? L(s, `Team approved ${because.amount ? money(because.amount, ch.caps.currency) + " for " : ""}#${(s.conts[because.tid] as Thread).name}`, `团队批准了 #${(s.conts[because.tid] as Thread).name}${because.amount ? ` 的 ${money(because.amount, ch.caps.currency)}` : ""}`) : L(s, "Team decision changed", "团队决策有变");
  const overWhy = L(s, "over budget, replaced by a revised plan", "超出预算，已换成修改后的方案");
  await agentSay(ctx, aid, f.tid, async () => {
    const st = (await load(ctx.slug))!.state;
    const raw = await callModel(ctx, a, agentSystem(st, a), `The team just approved: "${because?.text || "a new decision"}". Your draft "${f.text}"${f.amount ? ` costs ${money(f.amount, ch.caps.currency)}` : ""} no longer fits.${left != null ? ` You have ${money(left, ch.caps.currency)} left.` : ""} Revise it. Reply ONLY with JSON {"reply":"1-2 sentences starting with what the team approved","finding":{"kind":"Recommendation","text":"one sentence under 25 words","tag":"${f.tag || "null"}","amount": number or null,"suggest":{"verdict":"keep|reject","why":"under 12 words"}}}. For "suggest", review it like a critical teammate, not its author: say reject when it is vague, repeats or contradicts an approved decision, is out of scope for the goal and deadline, or costs more than it returns. Do not default to keep.`, 400);
    const j = parseJSON<{ reply?: string; finding?: FindingIn }>(raw);
    const nf = cleanFinding(j?.finding);
    if (j?.reply && nf) return { text: j.reply, findings: [nf], supersedeTag: f.tag, supersedeReason: overWhy };
    const demo = /pricing/.test(a.task);
    const amt = left != null ? Math.max(0, left) : f.amount;
    if (isZh(st)) {
      const text = demo ? "学生定价试点：认证学生首月 8 折" : `缩小版：${f.text}`;
      return { text: `${lead}，我这边还剩 ${amt != null ? money(amt, ch.caps.currency) : "更少的预算"}。修改为：${text}${amt ? `，${money(amt, ch.caps.currency)}` : ""}。`, findings: [{ kind: "Recommendation", text, tag: f.tag, amount: f.tag === "budget" ? amt : null }], supersedeTag: f.tag, supersedeReason: overWhy };
    }
    const text = demo ? "Student pricing pilot: 20% off for verified students in month one" : `Scaled-down version: ${f.text.charAt(0).toLowerCase() + f.text.slice(1)}`;
    return { text: `${lead}, so I have ${amt != null ? money(amt, ch.caps.currency) : "less room"}. Revised: ${text.charAt(0).toLowerCase() + text.slice(1)}${amt ? `, ${money(amt, ch.caps.currency)}` : ""}.`, findings: [{ kind: "Recommendation", text, tag: f.tag, amount: f.tag === "budget" ? amt : null }], supersedeTag: f.tag, supersedeReason: overWhy };
  }, {}, 1200);
}

// ------------------------------------------------------------------ approving
async function decide(ctx: Ctx, me: string, fids: string[], status: FindingStatus, reason?: string) {
  const res = await mutate(ctx.slug, (s) => {
    const done: Finding[] = [];
    for (const fid of fids) {
      const f = s.findings[fid];
      if (!f || f.status === status) continue;
      if (status === "approved" && f.status === "approved") continue;
      f.status = status;
      f.decidedBy = me;
      f.decidedAt = Date.now();
      if (status === "rejected") f.reason = reason || "rejected";
      done.push(f);
    }
    if (!done.length) return { done: [] as Finding[] };
    const verb = isZh(s) ? (status === "approved" ? "批准了" : status === "rejected" ? "否决了" : "暂时跳过") : status === "approved" ? "approved" : status === "rejected" ? "rejected" : "skipped for now";
    if (status !== "skipped") log(s, me, status, `${nameOf(s, me)} ${verb}${isZh(s) ? "：" : ": "}${done.map((f) => `“${f.text}”`).join("; ")}`);
    new Set(done.map((f) => f.channelId)).forEach((c) => runRules(s, c, me));
    return { done };
  });
  if (status === "approved" && res.done.length) {
    const skip = await rippleFrom(ctx, res.done);
    await triggerRelevant(ctx, res.done, skip);
    await maybeShip(ctx, res.done);
  }
  return { ok: true };
}

/** A choice card: the picked option becomes the decision, then it is approved like any card. */
async function chooseOption(ctx: Ctx, me: string, fid: string, i: number) {
  const r = await mutate(ctx.slug, (s) => {
    const f = s.findings[fid];
    const o = f?.options?.[i];
    if (!f || !o) return { error: "That option is gone." };
    if (f.status === "approved") return { error: "Already decided." };
    f.text = (isZh(s) ? `${f.text.replace(/[?？:：。.\s]+$/, "")}：${o}` : `${f.text.replace(/[?:.\s]+$/, "")}: ${o}`).slice(0, 240);
    delete f.options;
    f.chosen = true;
    f.picked = o;
    f.suggest = null;
    return { ok: true };
  });
  if ("error" in r) return r;
  return decide(ctx, me, [fid], "approved");
}

async function editFinding(ctx: Ctx, me: string, fid: string, text: string) {
  const t = text.trim();
  if (!t) return { error: "Text can't be empty." };
  return mutate(ctx.slug, (s) => {
    const f = s.findings[fid];
    if (!f) return { error: "Finding not found." };
    const old = f.text;
    f.text = t.slice(0, 240);
    f.edited = true;
    const amt = t.match(/(?:HK\$|\$)\s*([\d,.]+)\s*(k)?/i);
    if (f.tag === "budget" && amt) f.amount = Number(amt[1].replace(/,/g, "")) * (amt[2] ? 1000 : 1);
    log(s, me, "edit", `${nameOf(s, me)} edited “${old}” → “${f.text}”`);
    runRules(s, f.channelId, me);
    return { ok: true };
  });
}

async function resolveConflict(ctx: Ctx, me: string, cidc: string, keep: string) {
  const res = await mutate(ctx.slug, (s) => {
    const c = s.conflicts[cidc];
    if (!c || c.state === "resolved") return { error: "That conflict was already resolved." };
    const ch = s.conts[c.channelId] as Channel;
    if (s.settings.conflictDecider === "owner" && ch.ownerId && ch.ownerId !== me)
      return { error: `${nameOf(s, ch.ownerId)} owns #${ch.name}, so they decide this conflict.` };
    if (keep === "both") {
      c.state = "kept_both";
      c.resolvedBy = me;
      log(s, me, "conflict", `${nameOf(s, me)} kept both options for now`);
      return { ok: true, revise: [] as string[], kept: null as Finding | null };
    }
    if (c.kind === "time") {
      const ch2 = c.choices?.find((x) => x.id === keep);
      if (!ch2) return { error: "Unknown option." };
      const fs = c.findingIds.map((id) => s.findings[id]).filter(Boolean);
      const plan = fs.find((f) => !s.agents[f.author] || !/\b(build|code)/.test(s.agents[f.author].task)) || fs[0];
      if (keep === "later" && plan) { plan.text = L(s, "Referral codes for ambassadors in week 2, after launch", "上线后第二周再给校园大使推荐码"); plan.edited = true; }
      if (keep === "move") for (const t of threads(s)) if (t.channelId === c.channelId && t.deadline) t.deadline = "Wed";
      c.resolution = keep === "later" ? L(s, "Launch without referral codes, add them in week 2", "先不带推荐码上线，第二周再加") : L(s, "Moved launch to Wednesday so referral codes make it", "上线改到周三，让推荐码赶得上");
      // The plan item is the decision; the Code Agent's estimate was input to it, so it's marked handled, not approved.
      for (const f of fs) {
        if (f === plan) { if (f.status !== "approved") { f.status = "approved"; f.decidedBy = me; f.decidedAt = Date.now(); } }
        else { f.status = "superseded"; f.reason = L(s, `handled · ${c.resolution.toLowerCase()}`, `已处理 · ${c.resolution}`); f.decidedBy = null; }
      }
      c.state = "resolved";
      c.resolvedBy = me;
      log(s, me, "conflict", L(s, `${nameOf(s, me)} resolved a time conflict: ${c.resolution}`, `${nameOf(s, me)} 解决了时间冲突：${c.resolution}`));
      sys(s, c.channelId, L(s, `${nameOf(s, me)} resolved the conflict: ${c.resolution}.`, `${nameOf(s, me)} 解决了冲突：${c.resolution}。`));
      return { ok: true, revise: [] as string[], kept: null as Finding | null };
    }
    const k = s.findings[keep];
    if (!k) return { error: "Unknown option." };
    if (k.status !== "approved") { k.status = "approved"; k.decidedBy = me; k.decidedAt = Date.now(); }
    const others = c.findingIds.map((id) => s.findings[id]).filter((f) => f && f.id !== k.id && f.status !== "approved");
    c.state = "resolved";
    c.resolvedBy = me;
    const tn = (f: Finding) => "#" + (s.conts[f.tid] as Thread).name;
    if (c.kind === "budget") {
      const left = (ch.caps.budget || 0) - approvedBudget(s, ch.id);
      // The losing drafts leave the decision counts right away; their agents post a revised plan.
      others.forEach((f) => { f.status = "rejected"; f.reason = isZh(s) ? `超出预算 · ${s.agents[f.author] ? nameOf(s, f.author) + " 正在重新规划" : "需要缩小方案"}` : `over budget · ${s.agents[f.author] ? nameOf(s, f.author) + " is re-planning" : "needs a smaller plan"}`; });
      c.resolution = isZh(s) ? `保留 ${tn(k)}${others.length ? `，请 ${others.map((f) => nameOf(s, f.author)).join("、")} 控制在 ${money(left, ch.caps.currency)} 以内` : ""}` : `Kept ${tn(k)}${others.length ? `, asked ${others.map((f) => nameOf(s, f.author)).join(", ")} to fit ${money(left, ch.caps.currency)}` : ""}`;
    } else {
      others.forEach((f) => { f.status = "rejected"; f.reason = L(s, `conflicted with ${tn(k)}; the team kept that`, `与 ${tn(k)} 冲突；团队保留了后者`); });
      c.resolution = L(s, `Kept ${tn(k)}`, `保留 ${tn(k)}`);
    }
    log(s, me, "conflict", L(s, `${nameOf(s, me)} resolved a ${c.kind} conflict: ${c.resolution}`, `${nameOf(s, me)} 解决了冲突：${c.resolution}`));
    sys(s, c.channelId, L(s, `${nameOf(s, me)} resolved the conflict: ${c.resolution}.`, `${nameOf(s, me)} 解决了冲突：${c.resolution}。`));
    return { ok: true, revise: c.kind === "budget" ? others.filter((f) => s.agents[f.author]).map((f) => f.id) : [], kept: k };
  });
  if ("error" in res) return res;
  const skip = new Set<string>();
  const s = (await load(ctx.slug))!.state;
  for (const fid of res.revise) {
    const a = s.findings[fid]?.author;
    if (a) skip.add(a);
    if (ctx.allow()) ctx.bg(revise(ctx, a!, fid, res.kept?.id || null));
  }
  if (res.kept) {
    await triggerRelevant(ctx, [res.kept], skip);
    await maybeShip(ctx, [res.kept]);
  }
  return { ok: true };
}

async function resolveInstr(ctx: Ctx, me: string, msgId: string, i: number) {
  const out = await mutate(ctx.slug, (s) => {
    const m = findMsg(s, msgId);
    const c = m?.card as (Card & { agent: string; tag: string; opts: { value: string }[]; state: string; chosen?: number; by?: string }) | undefined;
    if (!m || !c || c.type !== "iconflict" || c.state !== "open") return null;
    const t = s.conts[m.cid] as Thread;
    const owner = t?.ownerId;
    if (s.settings.conflictDecider === "owner" && owner && owner !== me && s.people[owner]) return { error: `${nameOf(s, owner)} owns #${t.name}, so they decide.` };
    const o = c.opts[i];
    c.state = "resolved"; c.chosen = i; c.by = me;
    const a = s.agents[c.agent];
    a.instr[c.tag] = { value: o.value, by: me, msg: m.id };
    a.status = "idle";
    log(s, me, "conflict", `${nameOf(s, me)} chose ${o.value} for ${c.tag}`);
    return { aid: a.id, cid: m.cid, value: o.value, tag: c.tag, mid: m.id };
  });
  if (!out) return { error: "That conflict was already resolved." };
  if ("error" in out) return out;
  const zr = isZh((await load(ctx.slug))?.state);
  const said = await agentSay(ctx, out.aid, out.cid, async () => ({ text: zr ? `谢谢。按 ${out.value} 来，继续工作。` : `Thanks. Going with ${out.value}. Resuming work.`, findings: [{ kind: "Decision", text: `${cap1(out.tag)}: ${out.value} (chosen after a conflict)`, tag: out.tag }], supersedeTag: out.tag }), { replyTo: out.mid }, 500);
  // The owner already chose, so the resulting decision goes straight into team memory.
  await mutate(ctx.slug, (s) => {
    for (const id of ((said.card?.ids as string[]) || [])) {
      const f = s.findings[id];
      if (f && f.status === "draft") { f.status = "approved"; f.decidedBy = me; f.decidedAt = Date.now(); }
    }
    log(s, me, "approved", `${nameOf(s, me)} approved: “${cap1(out.tag)}: ${out.value}”`);
  });
  return { ok: true };
}

/** Folds sub-threads back into their channel: one summary card there, each sub-thread marked merged (still readable, can be reopened). */
async function mergeThreads(ctx: Ctx, me: string, cid: string, tids: string[], scope: string, summary: string) {
  const res = await mutate(ctx.slug, (s) => {
    const ch = s.conts[cid] ? cid : s.channelOrder[0];
    const ts = tids.map((id) => s.conts[id] as Thread).filter((t) => t?.type === "thread" && ancestors(s, t.id).includes(ch) && !t.merged);
    const groups = ts.map((t) => ({ tid: t.id, kept: t.findings.filter((id) => s.findings[id]?.status === "approved"), open: t.findings.filter((id) => ["draft", "skipped"].includes(s.findings[id]?.status)).length }));
    const into = (s.conts[ch].type === "thread" ? "↳ " : "#") + s.conts[ch].name;
    const what = ts.length ? ts.map((t) => "↳ " + t.name).join(isZh(s) ? "、" : ", ") : scope;
    const m = sys(s, ch, L(s, `${nameOf(s, me)} merged ${what} into ${into}. ${summary}`, `${nameOf(s, me)} 把 ${what} 合并回 ${into}。${summary}`), { card: { type: "merged", groups, by: me } });
    for (const t of ts) {
      t.merged = { by: me, at: Date.now(), msg: m.id };
      t.status = "done";
      sys(s, t.id, L(s, `${nameOf(s, me)} merged this sub-thread into ${into}. Its decisions live in team memory.`, `${nameOf(s, me)} 把这个子频道合并回 ${into}。它的决策已存入团队记忆。`));
    }
    log(s, me, "merge", L(s, `${nameOf(s, me)} merged ${what} into ${into}: ${summary}`, `${nameOf(s, me)} 把 ${what} 合并回 ${into}：${summary}`));
    return { ok: true as const, ch, tids: ts.map((t) => t.id) };
  });
  if (res.ok) for (const tid of res.tids) ctx.bg(handoff(ctx, tid, res.ch));
  return { ok: true };
}

/**
 * Like folding a side chat back into the main one: the merged sub-thread's agent writes a handoff
 * (what was decided, what's still open, what the parent should know). It's posted in the parent and
 * saved to the parent's memory, so the parent's agents and its other sub-threads carry it forward.
 */
async function handoff(ctx: Ctx, tid: string, into: string) {
  const s = (await load(ctx.slug))!.state;
  const t = s.conts[tid] as Thread;
  const a = s.agents[t.agents[0]];
  if (!t || !a) return;
  const all = [t, ...descendants(s, tid)];
  const fs = all.flatMap((x) => x.findings.map((id) => s.findings[id]).filter(Boolean));
  const kept = fs.filter((f) => f.status === "approved");
  const open = fs.filter((f) => f.status === "draft" || f.status === "skipped");
  const dropped = fs.filter((f) => f.status === "rejected");
  const where = (s.conts[into].type === "thread" ? "↳ " : "#") + s.conts[into].name;
  const raw = await callModel(ctx, a, agentSystem(s, a),
    `↳ ${t.name} is being merged back into ${where}. Write the handoff the people and agents in ${where} need.

Approved:
${kept.map((f) => `- ${f.text}${f.amount ? ` (${money(f.amount)})` : ""}`).join("\n") || "(none)"}
Still open:
${open.map((f) => `- ${f.text}`).join("\n") || "(none)"}
Rejected:
${dropped.map((f) => `- ${f.text}`).join("\n") || "(none)"}

Conversation:
${recent(s, tid, 30)}

Reply ONLY with JSON: {"summary":"2 sentences: what this sub-thread set out to do and where it landed","points":["3-5 points, each under 20 words: decisions with their reasons, constraints the parent must keep in mind, and what is still open"]}`, 700);
  const j = parseJSON<{ summary?: string; points?: string[] }>(raw);
  const zh = isZh(s);
  const summary = j?.summary ? String(j.summary) : zh ? `这个子频道有 ${kept.length} 项决策获批，${open.length} 项仍待定。` : `↳ ${t.name} worked on ${t.task}. ${kept.length} decision${kept.length === 1 ? "" : "s"} approved, ${open.length} still open.`;
  const points = Array.isArray(j?.points) && j!.points.length ? j!.points.map(String).slice(0, 6)
    : [...kept.map((f) => `${zh ? "已定：" : "Decided: "}${f.text}${f.amount ? ` (${money(f.amount)})` : ""}`), ...open.map((f) => `${zh ? "待定：" : "Still open: "}${f.text}`), ...dropped.slice(0, 2).map((f) => `${zh ? "已排除：" : "Ruled out: "}${f.text}`)].slice(0, 6);
  const body = `${summary}
${points.map((p) => `• ${p}`).join("\n")}`;
  await agentSay(ctx, a.id, into, async () => ({
    text: `${zh ? "交接自" : "Handoff from"} ↳ ${t.name}${zh ? "：" : ":"}
${body}`,
    after: (st: ServerState) => {
      const files = (st.files ||= {});
      const id = uid(st, "file");
      const text = `# ${zh ? "交接自" : "Handoff from"} ↳ ${t.name}

${body}
`;
      files[id] = { id, kind: "note", name: `handoff-${t.name}.md`, text, size: text.length, addedBy: a.id, at: Date.now(), scope: st.conts[into].type === "thread" ? into : null };
      for (const x of all) for (const aid of x.agents) if (st.agents[aid]) st.agents[aid].status = "idle";
      log(st, a.id, "memory", L(st, `${a.name} handed off ↳ ${t.name} to ${where}; saved to memory`, `${a.name} 把 ↳ ${t.name} 交接给 ${where}，已存入记忆`));
    },
  }), {}, 900);
}

/** A new top-level channel with its own goal, owner and (optional) budget cap. */
function createChannel(ctx: Ctx, me: string, raw: string, goal: string) {
  const name = raw.trim().toLowerCase().replace(/^#/, "").replace(/[^\w\s-]/g, "").replace(/\s+/g, "-").slice(0, 24);
  if (!name) return Promise.resolve({ error: "Give the channel a name." });
  return mutate(ctx.slug, (s) => {
    if (s.channelOrder.some((id) => s.conts[id].name === name)) return { error: `#${name} already exists.` };
    const id = uid(s, "ch");
    const m = goal.match(/budget\s*(?:HK)?\$?\s*([\d.,]+)\s*(k)?/i);
    const budget = m ? Math.round(parseFloat(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1)) : undefined;
    s.conts[id] = { id, type: "channel", name, goal: goal.trim().slice(0, 160), caps: { budget, currency: "HK$" }, ownerId: me, messages: [] };
    s.channelOrder.push(id);
    sys(s, id, `${nameOf(s, me)} created #${name}${goal.trim() ? `. Goal: ${goal.trim()}` : ""}. Split it into sub-threads when you're ready.`);
    log(s, me, "split", `${nameOf(s, me)} created #${name}`);
    return { ok: true, id };
  });
}

async function sendBack(ctx: Ctx, me: string, fids: string[], note: string) {
  const back = await mutate(ctx.slug, (s) => {
    const by: Record<string, string[]> = {};
    for (const id of fids) {
      const f = s.findings[id];
      if (!f) continue;
      f.status = "draft";
      f.reason = `sent back: ${note || "needs more work"}`;
      (by[f.tid] ||= []).push(id);
    }
    const out: { tid: string; aid: string | null; msg: Msg }[] = [];
    for (const [tid, ids] of Object.entries(by)) {
      const t = s.conts[tid] as Thread;
      t.status = "working";
      t.merged = null;
      const msg = post(s, tid, { atype: "person", author: me, text: `Sent back ${ids.length} item(s) from the merge report: ${note || "needs more work"}` });
      out.push({ tid, aid: t.agents[0] || null, msg });
    }
    log(s, me, "sendBack", `${nameOf(s, me)} sent ${fids.length} item(s) back: ${note || "needs more work"}`);
    return out;
  });
  for (const b of back) if (b.aid && ctx.allow()) ctx.bg(agentRespond(ctx, b.aid, b.msg, b.tid));
  return { ok: true };
}

async function restore(ctx: Ctx, me: string, hid: string) {
  return mutate(ctx.slug, (s) => {
    const h = s.history.find((x) => x.id === hid);
    if (!h) return { error: "Checkpoint not found." };
    for (const f of Object.values(s.findings)) {
      const st = h.statuses[f.id];
      if (st) f.status = st;
      else if (f.status === "approved") { f.status = "superseded"; f.reason = `undone: returned to the ${h.time} checkpoint`; }
    }
    for (const c of Object.values(s.conflicts)) if (c.state !== "resolved") c.state = "resolved";
    s.channelOrder.forEach((c) => runRules(s, c, me));
    log(s, me, "restore", `${nameOf(s, me)} returned memory to the checkpoint at ${h.time} (“${h.text.slice(0, 80)}”)`);
    sys(s, s.channelOrder[0], `${nameOf(s, me)} returned team memory to the ${h.time} checkpoint. Undo is in History.`);
    return { ok: true };
  });
}

// ------------------------------------------------------------------ AI conflict check
async function checkConflicts(ctx: Ctx, me: string, cid: string, m: Msg) {
  const s0 = (await load(ctx.slug))!.state;
  const ch = chanOf(s0, cid);
  await agentSay(ctx, "coordinator", cid, async () => {
    const st = (await load(ctx.slug))!.state;
    const items = Object.values(st.findings).filter((f) => f.channelId === ch.id && ["draft", "skipped", "approved"].includes(f.status));
    const raw = await callModel(ctx, null, "You check a team's findings for contradictions in meaning (not budget arithmetic). Reply ONLY with JSON: [{\"a\":\"id\",\"b\":\"id\",\"why\":\"short reason\"}] or [].", items.map((f) => `${f.id} [${f.status}] (#${(st.conts[f.tid] as Thread).name}) ${f.text}`).join("\n"), 400);
    const pairs = parseJSON<{ a: string; b: string; why: string }[]>(raw);
    const openRules = Object.values(st.conflicts).filter((c) => c.channelId === ch.id && c.state === "open").length;
    if (!raw) return { text: `Rule checks found ${openRules ? `${openRules} open conflict(s), shown above` : "no conflicts"}. The deeper AI check needs a model key.` };
    const valid = (pairs || []).filter((p) => st.findings[p.a] && st.findings[p.b] && p.a !== p.b).slice(0, 3);
    return {
      text: valid.length ? `I found ${valid.length} possible conflict(s) in meaning:` : `No conflicts in meaning found.${openRules ? ` ${openRules} rule conflict(s) still open above.` : ""}`,
      after: (s: ServerState) => {
        for (const p of valid) {
          const c: Conflict = { id: uid(s, "c"), channelId: ch.id, kind: "ai", tag: "meaning", findingIds: [p.a, p.b], msgIds: [], state: "open", note: p.why, createdAt: Date.now() };
          s.conflicts[c.id] = c;
          c.msgIds.push(sys(s, ch.id, "Conflict", { card: { type: "conflict", id: c.id } }).id);
        }
      },
    };
  }, { replyTo: m.id }, 900);
}

// ------------------------------------------------------------------ catch-up, agents, handover, reset
async function postSummary(ctx: Ctx, m: Msg | null, forId: string | null) {
  const s = (await load(ctx.slug))!.state;
  const ch = s.conts[s.channelOrder[0]] as Channel;
  const ts = threads(s);
  const dec = Object.values(s.findings).filter((f) => f.status === "approved");
  const waiting = Object.values(s.findings).filter((f) => f.status === "draft" || f.status === "skipped");
  const open = Object.values(s.conflicts).filter((c) => c.state === "open");
  const lines = [
    `Goal: ${ch.goal || "not set yet"}`,
    `${ts.length} sub-thread(s)${ts.length ? ": " + ts.map((t) => `#${t.name} (${nameOf(s, t.ownerId)})`).join(", ") : ""}.`,
    `${dec.length} approved decision(s)${dec.length ? ": " + dec.slice(-3).map((f) => `“${f.text}”`).join("; ") : ""}.`,
    `${waiting.length} finding(s) waiting for a decision.`,
    open.length ? `${open.length} open conflict(s) need ${nameOf(s, ch.ownerId)}.` : "No open conflicts.",
  ];
  await agentSay(ctx, "coordinator", ch.id, async () => ({ text: forId ? `Welcome back, ${nameOf(s, forId)}. Here's what happened while you were gone:` : "Here's where things stand:", card: { type: "summary", lines } }), { replyTo: m?.id || null, visibleTo: forId }, 500);
}

async function createAgent(ctx: Ctx, me: string, b: Record<string, unknown>) {
  const name = String(b.name || "").replace(/[^\w]/g, "").slice(0, 20);
  if (!name) return { error: "Give the agent a name, for example /agent Pitch" };
  const out = await mutate(ctx.slug, (s) => {
    let h = cap1(name);
    let n = 2;
    while (byHandle(s, h)) h = cap1(name) + n++;
    const id = uid(s, "a");
    s.agents[id] = { id, name: agentName(s, h), handle: h, task: String(b.task || `helping the team (${h.toLowerCase()})`).slice(0, 80), threadId: null, ownerId: me, model: String(b.model || "").trim() || null, instructions: String(b.instructions || "").slice(0, 600), replyMode: b.replyMode === "relevant" ? "relevant" : "mention", status: "idle", instr: {} };
    const an = s.agents[id].name;
    sys(s, s.channelOrder[0], L(s, `${nameOf(s, me)} added ${an}${s.agents[id].model ? ` (${s.agents[id].model})` : ""}. It starts from the team's approved decisions only.`, `${nameOf(s, me)} 添加了${an}${s.agents[id].model ? `（${s.agents[id].model}）` : ""}。它只从团队已批准的决策开始。`));
    log(s, me, "agent", L(s, `${nameOf(s, me)} added ${an}`, `${nameOf(s, me)} 添加了${an}`));
    return { ok: true, aid: id, handle: h };
  });
  return out;
}

async function handover(ctx: Ctx, me: string, tid: string, to: string) {
  return mutate(ctx.slug, (s) => {
    const t = s.conts[tid] as Thread;
    if (!t || t.type !== "thread") return { error: "Sub-thread not found." };
    const isAgent = !!s.agents[to];
    if (!s.people[to] && !isAgent) return { error: "Pick a person or agent." };
    const prev = t.ownerId;
    t.ownerId = to;
    t.ownerKind = isAgent ? "agent" : "person";
    if (!isAgent && !t.people.includes(to)) t.people.push(to);
    const msgs = t.messages.filter((x) => x.atype !== "system").length;
    sys(s, tid, `${nameOf(s, me)} handed #${t.name} to ${nameOf(s, to)} (was ${nameOf(s, prev)}). Full context attached: ${msgs} message(s), ${t.findings.length} finding(s).`);
    sys(s, t.channelId, `Handover: #${t.name} is now owned by ${nameOf(s, to)}`, { card: { type: "jump", cid: tid } });
    log(s, me, "handover", `#${t.name}: ${nameOf(s, prev)} → ${nameOf(s, to)}`);
    return { ok: true };
  });
}

async function reset(ctx: Ctx, me: string) {
  const row = await load(ctx.slug);
  if (!row) return { error: "Server not found." };
  if (row.state.template === "blank") return { error: "Only demo servers can be reset." };
  const fresh = newServer(ctx.slug, row.state.template, row.state.name, row.state.lang || "en");
  fresh.secrets = row.state.secrets;
  for (const p of Object.values(row.state.people)) if (!fresh.people[p.id]) fresh.people[p.id] = { ...p, lastSeen: 0 };
  await mutate(ctx.slug, (s) => {
    Object.assign(s, fresh);
    sys(s, "launch", L(s, `${nameOf(s, me)} reset the demo server.`, `${nameOf(s, me)} 重置了演示空间。`));
  });
  return { ok: true };
}

/** /try: give a visitor their own copy of the demo with sub-threads already running. */
export async function makeTryServer(lang: "en" | "zh" = "en") {
  const zh = lang === "zh";
  const slug = `try-${zh ? "zh-" : ""}${Math.random().toString(36).slice(2, 8)}`;
  await create(newServer(slug, "demo", undefined, lang));
  const ctx = new Ctx(slug);
  const m = await mutate(slug, (s) => post(s, "launch", { atype: "person", author: "lia", text: zh ? "@Coordinator 拆成推广、定价和开发" : "@Coordinator split this into growth, pricing and build" }));
  const items = [
    { name: zh ? "推广" : "growth", task: "growth", owner: "lia" },
    { name: zh ? "定价" : "pricing", task: "pricing", owner: "utku" },
    { name: zh ? "开发" : "build", task: "build", owner: "utku" },
  ];
  const sm = await mutate(slug, (s) => post(s, "launch", { atype: "agent", author: "coordinator", text: zh ? "我建议这样拆分。每个子频道都配一个智能体和一位负责人。" : "Here's how I'd split this. Each sub-thread gets an agent and an owner.", replyTo: m.id, card: { type: "split", items, state: "pending", channel: "launch" } }));
  await confirmSplit(ctx, "lia", sm.id);
  return { slug, ctx };
}


// ------------------------------------------------------------------ Code Agent (scripted in the demo)
const isCodeAgent = (s: ServerState, aid: string) => !!s.agents[aid] && /^\W*(build|code|dev)/i.test(s.agents[aid].task);
const codeAgentOf = (s: ServerState, channelId: string) => Object.values(s.agents).find((a) => a.threadId && (s.conts[a.threadId] as Thread)?.channelId === channelId && isCodeAgent(s, a.id));

/** Reads the team's drafts against the repo and flags anything that can't be built in time. */
async function codeAgentFirstPass(ctx: Ctx, aid: string, tid: string, i: number, isTry: boolean) {
  await sleep(300 + i * 300);
  const zh = isZh((await load(ctx.slug))?.state);
  await agentSay(ctx, aid, tid, async () => ({ text: zh ? "我在关注团队的决策。我会检查哪些能在上线前做出来，并把获批的内容以 PR 的形式交付。" : "Watching the team's decisions. I'll check what can be built before launch, and ship approved ones as pull requests." }), {}, 400);
  await sleep(Number(process.env.DEMO_BUILD_DELAY_MS || (isTry ? 3500 : 6000)));
  const s0 = (await load(ctx.slug))!.state;
  const ref = Object.values(s0.findings).find((f) => f.tag === "referrals" && (f.status === "draft" || f.status === "skipped"));
  if (!ref) return;
  await agentSay(ctx, aid, tid, async () => ({
    text: zh ? "对照草案检查了代码库。其中一项赶不上上线：" : `Checked the repo against the drafts. One of them won't make launch:`,
    findings: [{ kind: "Risk", text: zh ? "目前还没有推荐系统。做推荐码大约需要 6 天" : "No referral system exists yet. Referral codes need about 6 days to build", tag: "referrals" }],
    fixture: true,
    after: (s: ServerState, m: Msg) => {
      const mine = ((m.card?.ids as string[]) || [])[0];
      const r = s.findings[ref.id];
      if (!mine || !r || (r.status !== "draft" && r.status !== "skipped")) return;
      const launch = (s.conts[r.tid] as Thread)?.deadline || "Fri";
      const c: Conflict = {
        id: uid(s, "c"), channelId: r.channelId, kind: "time", tag: "referrals", findingIds: [r.id, mine], msgIds: [], state: "open",
        note: zh ? `推荐码大约需要 6 天才能做好，但${/^fri/i.test(launch) ? "周五（3 天后）" : launch}就要上线` : `Referral codes need about 6 days to build. Launch is ${/^fri/i.test(launch) ? "Friday, in 3 days" : launch}`,
        choices: zh ? [{ id: "later", label: "先不带推荐码上线，第二周再加" }, { id: "move", label: "上线改到周三" }] : [{ id: "later", label: "Launch without, add in week 2" }, { id: "move", label: "Move launch to Wed" }],
        createdAt: Date.now(),
      };
      s.conflicts[c.id] = c;
      for (const cid of new Set([r.channelId, r.tid, tid])) c.msgIds.push(sys(s, cid, zh ? "时间冲突" : "Time conflict", { card: { type: "conflict", id: c.id } }).id);
    },
  }), {}, 900);
}

/** An approved decision that needs code: the Code Agent picks it up and opens a PR for two approvals. */
async function maybeShip(ctx: Ctx, approved: Finding[]) {
  const s = (await load(ctx.slug))!.state;
  if (s.template !== "demo") return;
  for (const f of approved) {
    const t = s.conts[f.tid] as Thread;
    if (!t || f.tag !== "budget") continue;
    if (!(/pricing/.test(t.task) && /student|学生/i.test(f.text))) continue;
    const code = codeAgentOf(s, f.channelId);
    if (!code?.threadId) continue;
    const already = Object.values(s.conts).some((c) => c.messages.some((m) => m.card?.type === "code" && m.card.fid === f.id));
    if (already) continue;
    const ch = s.conts[f.channelId] as Channel;
    await mutate(ctx.slug, (st) => { sys(st, f.tid, L(st, `→ ${code.name} picked this up in ↳ ${(st.conts[code.threadId!] as Thread).name}`, `→ ${code.name} 在 ↳ ${(st.conts[code.threadId!] as Thread).name} 接手了这一项`), { card: { type: "jump", cid: code.threadId } }); });
    ctx.bg(agentSay(ctx, code.id, code.threadId, async () => {
      const card: PRCard = {
        type: "code", fid: f.id, ...(isZh(s) ? PR_FIXTURE_ZH : PR_FIXTURE),
        summary: isZh(s) ? `接手了已批准的决策“${f.text}${f.amount ? `，${money(f.amount, ch.caps.currency)}` : ""}”。用 .edu.hk 邮箱的学生结账时会看到学生价，注册页也写明了。` : `Picked up the approved decision "${f.text}${f.amount ? `, ${money(f.amount, ch.caps.currency)}` : ""}". Students with a .edu.hk email now see the student price at checkout, and the signup page says so.`,
        approvals: { copy: null, code: null }, state: "open",
      };
      return { text: card.summary, card };
    }, {}, 2600));
  }
}

async function approvePR(ctx: Ctx, me: string, msgId: string, part: "copy" | "code") {
  return mutate(ctx.slug, (s) => {
    const m = findMsg(s, msgId);
    const c = m?.card as PRCard | undefined;
    if (!m || c?.type !== "code" || c.state !== "open") return { error: "That change was already handled." };
    const t = s.conts[m.cid] as Thread;
    const ch = s.conts[t.channelId] as Channel;
    const who = part === "copy" ? ch.ownerId : t.ownerId;
    if (who && who !== me && s.people[who]) return { error: L(s, `${nameOf(s, who)} approves the ${part === "copy" ? "copy and look" : "code"} here.`, `这里的${part === "copy" ? "文案和外观" : "代码"}由 ${nameOf(s, who)} 批准。`) };
    if (c.approvals[part]) return { error: "Already approved." };
    c.approvals[part] = { by: me, at: Date.now() };
    log(s, me, "approved", L(s, `${nameOf(s, me)} approved the ${part === "copy" ? "copy and look" : "code"} of PR #${c.pr}`, `${nameOf(s, me)} 批准了 PR #${c.pr} 的${part === "copy" ? "文案和外观" : "代码"}`));
    if (c.approvals.copy && c.approvals.code) {
      c.state = "shipped";
      let f = s.findings[c.fid];
      if (!f) {
        // A prototype built on command has no card behind it: record it as an approved decision.
        f = addFinding(s, t.id, m.author!, m.id, { kind: "Decision", text: `Prototype: ${c.title}` });
        f.status = "approved"; f.decidedBy = me; f.decidedAt = Date.now(); f.suggest = null;
        c.fid = f.id;
      }
      if (f) f.shipped = `PR #${c.pr}`;
      log(s, me, "shipped", L(s, `PR #${c.pr} shipped: ${c.title}`, `PR #${c.pr} 已上线：${c.title}`));
      sys(s, m.cid, L(s, `PR #${c.pr} merged · ${c.title}. Copy ${nameOf(s, c.approvals.copy.by)}, code ${nameOf(s, c.approvals.code.by)}.`, `PR #${c.pr} 已合并 · ${c.title}。文案 ${nameOf(s, c.approvals.copy.by)}，代码 ${nameOf(s, c.approvals.code.by)}。`));
      if (f) sys(s, t.channelId, L(s, `Shipped: “${f.text}” is live (PR #${c.pr}).`, `已上线：“${f.text}”（PR #${c.pr}）。`));
    }
    return { ok: true, shipped: c.state === "shipped" };
  });
}

/** Hackathon: on "@Code build …" the Code Agent reads the approved decisions and opens the prototype PR. */
async function codeAgentBuild(ctx: Ctx, aid: string, m: Msg, fromCid: string) {
  const s0 = (await load(ctx.slug))!.state;
  const a = s0.agents[aid];
  const where = a.threadId!;
  const steered = fromCid !== where ? { cid: fromCid, by: m.author! } : null;
  if (steered) await mutate(ctx.slug, (st) => { sys(st, fromCid, `→ ${nameOf(st, m.author)} asked ${a.name} to build in ↳ ${(st.conts[where] as Thread).name}`, { card: { type: "jump", cid: where } }); });
  const ask = m.text.replace(/@\w+/g, "").trim();
  await agentSay(ctx, aid, where, async () => {
    const st = (await load(ctx.slug))!.state;
    const n = Object.values(st.findings).filter((f) => f.status === "approved" && f.channelId === (st.conts[where] as Thread).channelId).length;
    return { text: `On it. Reading the repo and the ${n || "team's"} approved decision${n === 1 ? "" : "s"} first, then I'll open a PR.` };
  }, { replyTo: m.id, steeredFrom: steered }, 900);
  return agentSay(ctx, aid, where, async () => {
    const card: PRCard = {
      type: "code", fid: "", ...BUILD_PR_FIXTURE,
      summary: `Built what ${nameOf(s0, m.author)} asked for${ask ? ` ("${ask.slice(0, 90)}")` : ""}: a landing page that pitches Synapsis and saves waitlist sign-ups to the database, with tests.`,
      approvals: { copy: null, code: null }, state: "open",
    };
    return { text: card.summary, card };
  }, {}, 2600);
}

/** Steering the Code Agent in plain words: it changes the signup copy and resets the copy approval. */
async function codeAgentSteer(ctx: Ctx, aid: string, m: Msg, fromCid: string) {
  const s0 = (await load(ctx.slug))!.state;
  const a = s0.agents[aid];
  const where = a.threadId!;
  const steered = fromCid !== where ? { cid: fromCid, by: m.author! } : null;
  if (steered) await mutate(ctx.slug, (st) => { sys(st, fromCid, L(st, `→ ${nameOf(st, m.author)} steered ${a.name} in #${(st.conts[where] as Thread).name}`, `→ ${nameOf(st, m.author)} 在 #${(st.conts[where] as Thread).name} 给 ${a.name} 下了新指令`), { card: { type: "jump", cid: where } }); });
  const quoted = m.text.match(/["“]([^"”]{3,80})["”]/)?.[1] || m.text.match(/「([^」]{2,80})」/)?.[1] || m.text.match(/'([^']{3,80})'/)?.[1] || m.text.replace(/@\w+/g, "").match(/\bsay\s+(.{3,80})$/i)?.[1]?.trim();
  const zh = isZh(s0);
  return agentSay(ctx, aid, where, async () => {
    const st = (await load(ctx.slug))!.state;
    const open = st.conts[where].messages.map((x) => x.card).find((c) => c?.type === "code" && c.state === "open") as PRCard | undefined;
    if (!open || !quoted) return { text: zh ? (open ? "把要改的原话放在引号里告诉我，我来更新页面。" : "暂时没什么可改的。下一个需要写代码的获批决策我会接手。") : open ? "Tell me the exact words in quotes and I'll update the page." : "Nothing to change yet. I'll pick up the next approved decision that needs code." };
    return {
      text: zh ? `页面已改成“${quoted}”。预览在 PR #${open.pr} 上；文案需要重新过目。` : `Updated the page to say “${quoted}”. Preview is on PR #${open.pr}; the copy needs a fresh look.`,
      after: (s: ServerState) => {
        const c = s.conts[where].messages.map((x) => x.card).find((x) => x?.type === "code" && x.state === "open") as PRCard | undefined;
        if (!c) return;
        c.preview = { ...c.preview, sub: quoted };
        c.approvals.copy = null;
        const page = c.steps.find((x) => x.op === "edit" && /page\.tsx$/.test(x.file))?.file || "app/page.tsx";
        c.steps = [...c.steps.filter((x) => !(x.op === "edit" && x.file === page)), { op: "edit", file: page, add: 14, del: 5 }];
      },
    };
  }, { replyTo: m.id, steeredFrom: steered }, 1100);
}


// ------------------------------------------------------------------ memory files
const MAX_FILE = 60_000;
const MAX_FILES = 20;
async function addFile(ctx: Ctx, me: string, b: Record<string, unknown>) {
  const name = String(b.name || "").trim().replace(/[\\/]/g, "_").slice(0, 80);
  const text = String(b.text || "");
  const kind = b.kind === "note" ? "note" : "file";
  if (!name) return { error: "Give it a name." };
  if (!text.trim()) return { error: `${name} is empty, or not a text file.` };
  return mutate(ctx.slug, (s) => {
    const files = (s.files ||= {});
    if (Object.keys(files).length >= MAX_FILES) return { error: `Memory holds ${MAX_FILES} files. Remove one first.` };
    const id = uid(s, "file");
    const scope = typeof b.scope === "string" && s.conts[b.scope] ? b.scope : null;
    files[id] = { id, kind, name, text: text.slice(0, MAX_FILE), size: text.length, addedBy: me, at: Date.now(), scope };
    log(s, me, "memory", L(s, `${nameOf(s, me)} added ${kind === "note" ? `a note, ${name},` : name} to team memory`, `${nameOf(s, me)} 把${kind === "note" ? "笔记 " : " "}${name} 加入了团队记忆`));
    const sc = scope ? s.conts[scope] : null;
    sys(s, scope || s.channelOrder[0], isZh(s) ? (sc ? `${nameOf(s, me)} 把 ${name} 加入了 ${sc.type === "thread" ? "↳ " : "#"}${sc.name} 的记忆。这里及其子频道的智能体都会读取。` : `${nameOf(s, me)} 把 ${name} 加入了团队记忆。从现在起每个智能体都会读取。`) : sc ? `${nameOf(s, me)} added ${name} to ${sc.type === "thread" ? "↳ " : "#"}${sc.name}'s memory. Agents here and in its sub-threads read it.` : `${nameOf(s, me)} added ${name} to team memory. Every agent reads it from now on.`);
    return { ok: true, cut: text.length > MAX_FILE };
  });
}
