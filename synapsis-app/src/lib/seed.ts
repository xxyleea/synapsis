import type { Agent, Person, ServerState } from "./types";

export function person(id: string, name: string, at = Date.now()): Person {
  return { id, name, handle: name.replace(/\W/g, ""), ini: name.slice(0, 2).toUpperCase(), joinedAt: at, lastSeen: 0 };
}

function coordinator(): Agent {
  return {
    id: "coordinator",
    name: "Coordinator",
    handle: "Coordinator",
    task: "splitting work and keeping the plan",
    threadId: null,
    ownerId: null,
    model: null,
    instructions: "Split goals into sub-threads and answer only from approved decisions.",
    replyMode: "mention",
    status: "idle",
    instr: {},
    builtin: "coordinator",
  };
}

/** A new server. The demo template has Lia and Utku and the campus-app goal set. */
export function newServer(slug: string, template: "demo" | "blank", name?: string): ServerState {
  const now = Date.now();
  const s: ServerState = {
    slug,
    name: name || (template === "demo" ? "Campus App Team" : "New team"),
    template,
    createdAt: now,
    seq: 0,
    people: {},
    agents: { coordinator: coordinator() },
    conts: {},
    channelOrder: ["launch"],
    threadOrder: [],
    findings: {},
    conflicts: {},
    history: [],
    typing: {},
    usage: { calls: 0, tokens: 0, cost: 0, lastError: null },
    settings: { approval: "human", conflictDecider: "owner", aiCheckEvery: 0 },
    secrets: {},
  };
  if (template === "demo") {
    s.people.lia = { ...person("lia", "Lia", now), role: "marketing" };
    s.people.utku = { ...person("utku", "Utku", now + 1), role: "developer" };
    s.conts.launch = {
      id: "launch",
      type: "channel",
      name: "launch",
      goal: "Launch our campus app at 3 universities · budget HK$50k",
      caps: { budget: 50000, currency: "HK$" },
      ownerId: "lia",
      messages: [],
    };
  } else {
    s.conts.launch = { id: "launch", type: "channel", name: "general", goal: "", caps: { currency: "HK$" }, ownerId: null, messages: [] };
  }
  return s;
}

// Fixed first findings for the demo, so the budget conflict happens every time.
// Everything after these is generated live (or scripted when there's no key).
export const FIXTURES: Record<string, { kind: "Recommendation" | "Decision"; text: string; tag: string | null; amount: number | null }[]> = {
  growth: [
    { kind: "Recommendation", text: "Campus ambassadors at HKU, CUHK and HKUST to drive the first sign-ups", tag: "budget", amount: 35000 },
    { kind: "Recommendation", text: "Run a launch event in week 2 with student societies", tag: null, amount: null },
    { kind: "Recommendation", text: "Referral codes so ambassadors can track who they bring in", tag: "referrals", amount: null },
  ],
  pricing: [{ kind: "Recommendation", text: "First-month 50% discount campaign for all new users", tag: "budget", amount: 25000 }],
};

/** The scripted Code Agent's change once the student pricing decision is approved (demo template). */
export const PR_FIXTURE = {
  pr: 42,
  title: "Add student pricing tier",
  steps: [
    { op: "read" as const, file: "src/pricing/plans.ts" },
    { op: "edit" as const, file: "src/pricing/plans.ts", add: 31, del: 2 },
    { op: "edit" as const, file: "src/checkout/coupon.ts", add: 40 },
    { op: "edit" as const, file: "app/signup/page.tsx", add: 13, del: 4 },
  ],
  test: "48 passed · 2.1s",
  preview: { title: "Campus App", sub: "Students: 20% off your first month", cta: "Sign up with your .edu.hk email" },
};
