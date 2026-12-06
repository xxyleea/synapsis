import type { Agent, Person, ServerState } from "./types";

export function person(id: string, name: string, at = Date.now()): Person {
  return { id, name, handle: name.replace(/\W/g, ""), ini: name.slice(0, 2).toUpperCase(), joinedAt: at, lastSeen: 0 };
}

function coordinator(zh = false): Agent {
  return {
    id: "coordinator",
    name: zh ? "协调智能体" : "Coordinator",
    handle: "Coordinator",
    task: zh ? "拆分任务、维护计划" : "splitting work and keeping the plan",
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
export function newServer(slug: string, template: "demo" | "blank" | "build", name?: string, lang: "en" | "zh" = "en"): ServerState {
  const now = Date.now();
  const zh = lang === "zh";
  const s: ServerState = {
    slug,
    name: name || (template === "demo" ? (zh ? "校园应用团队" : "Campus App Team") : template === "build" ? (zh ? "黑客松团队" : "Hackathon team") : zh ? "新团队" : "New team"),
    template,
    lang,
    createdAt: now,
    seq: 0,
    people: {},
    agents: { coordinator: coordinator(zh) },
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
      goal: zh ? "在 3 所大学上线我们的校园应用 · 预算 HK$50k" : "Launch our campus app at 3 universities · budget HK$50k",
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
export const FIXTURES: Record<string, { kind: "Recommendation" | "Decision"; text: string; tag: string | null; amount: number | null; suggest?: { verdict: "keep" | "reject"; why: string } }[]> = {
  growth: [
    { kind: "Recommendation", text: "Campus ambassadors at HKU, CUHK and HKUST to drive the first sign-ups", tag: "budget", amount: 35000 },
    { kind: "Recommendation", text: "Run a launch event in week 2 with student societies", tag: null, amount: null },
    { kind: "Recommendation", text: "Referral codes so ambassadors can track who they bring in", tag: "referrals", amount: null },
  ],
  pricing: [{ kind: "Recommendation", text: "First-month 50% discount campaign for all new users", tag: "budget", amount: 25000 }],
};

// The hackathon template ("build"): starts empty like a blank server, but a sub-thread about the
// business model or the pitch deck opens with fixed findings, so a budget conflict shows up every
// time on a HK$5k budget (3,000 + 2,800). Everything else comes from the live model.
export const BUILD_FIXTURES: typeof FIXTURES = {
  business: [
    { kind: "Recommendation", text: "Spend on a landing page and Instagram ads to test the waitlist before demo day", tag: "budget", amount: 3000 },
    { kind: "Recommendation", text: "Freemium: free for one team, HK$80 per seat a month for live agents and export", tag: null, amount: null },
  ],
  pitch: [
    { kind: "Recommendation", text: "Hire a freelance designer for the pitch deck and a 90-second demo video", tag: "budget", amount: 2800, suggest: { verdict: "reject", why: "Utku can make the deck; spend on validation instead" } },
    { kind: "Recommendation", text: "Open the deck on the pain: teams lose decisions between chats, docs and AI tools", tag: null, amount: null },
  ],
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

/** Hackathon template: once the team approves the waitlist landing page, the Code Agent ships it. */
export const BUILD_PR_FIXTURE = {
  pr: 7,
  title: "Waitlist landing page",
  steps: [
    { op: "read" as const, file: "app/page.tsx" },
    { op: "edit" as const, file: "app/page.tsx", add: 58, del: 3 },
    { op: "edit" as const, file: "app/api/waitlist/route.ts", add: 34 },
    { op: "edit" as const, file: "lib/db.ts", add: 12 },
  ],
  test: "12 passed · 1.4s",
  preview: { title: "Synapsis", sub: "One room for your team and its AI agents. Every decision becomes shared memory.", cta: "Join the waitlist" },
};

/** The demo's one decision that shapes every thread. Posted by the Growth Agent once every agent has drafted. */
export const AUDIENCE_CHOICE = {
  kind: "Decision" as const,
  text: "Which campus do we launch at first?",
  tag: "audience",
  options: ["HKU first, the others in week 3", "All three at once"],
};

/** What each agent rewrites once "HKU first" is approved: old draft (by text) → revision. */
export const AUDIENCE_RIPPLE: Record<string, { reply: string; replace: { match: RegExp; text: string; tag: string | null; amount: number | null }[]; add?: { kind: "Recommendation"; text: string; tag: string }[] }> = {
  growth: {
    reply: "Updated both drafts for HKU first.",
    replace: [
      { match: /ambassadors/i, text: "Campus ambassadors at HKU first; add CUHK and HKUST in week 3", tag: "budget", amount: 20000 },
      { match: /launch event/i, text: "Launch event in week 2 with HKU student societies", tag: null, amount: null },
    ],
  },
  pricing: {
    reply: "Narrowed the discount to HKU students, so it costs less than half.",
    replace: [{ match: /discount/i, text: "50% off the first month for HKU students, verified by a @connect.hku.hk email", tag: "budget", amount: 12000 }],
  },
  build: {
    reply: "Sign-up only needs one email domain at launch now.",
    replace: [],
    add: [{ kind: "Recommendation", text: "Sign-up accepts @connect.hku.hk emails at launch; CUHK and HKUST domains switch on in week 3", tag: "audience" }],
  },
};

// ------------------------------------------------------------------ Simplified Chinese demo content
// Same scenario, amounts and tags as the English fixtures above, so the rules and conflicts fire identically.
export const FIXTURES_ZH: typeof FIXTURES = {
  growth: [
    { kind: "Recommendation", text: "在港大、中大和科大招募校园大使，带来第一批注册用户", tag: "budget", amount: 35000 },
    { kind: "Recommendation", text: "第二周联合学生社团举办一场上线活动", tag: null, amount: null },
    { kind: "Recommendation", text: "做推荐码，让校园大使能追踪自己带来了多少人", tag: "referrals", amount: null },
  ],
  pricing: [{ kind: "Recommendation", text: "面向所有新用户的首月 5 折活动", tag: "budget", amount: 25000 }],
};

export const PR_FIXTURE_ZH = {
  ...PR_FIXTURE,
  title: "新增学生定价档",
  preview: { title: "校园应用", sub: "学生首月 8 折", cta: "用你的 .edu.hk 邮箱注册" },
};

export const AUDIENCE_CHOICE_ZH = {
  ...AUDIENCE_CHOICE,
  text: "我们先在哪所学校上线？",
  options: ["港大优先，其余两所第 3 周再上", "三所学校同时上线"],
};

export const AUDIENCE_RIPPLE_ZH: typeof AUDIENCE_RIPPLE = {
  growth: {
    reply: "两份草案都已按港大优先改好。",
    replace: [
      { match: /校园大使/, text: "先在港大招募校园大使；第 3 周再扩展到中大和科大", tag: "budget", amount: 20000 },
      { match: /上线活动/, text: "第二周联合港大学生社团举办上线活动", tag: null, amount: null },
    ],
  },
  pricing: {
    reply: "折扣只面向港大学生，成本降到不到一半。",
    replace: [{ match: /折/, text: "港大学生首月 5 折，用 @connect.hku.hk 邮箱验证", tag: "budget", amount: 12000 }],
  },
  build: {
    reply: "上线时注册只需要支持一个邮箱域名了。",
    replace: [],
    add: [{ kind: "Recommendation", text: "上线时注册只接受 @connect.hku.hk 邮箱；中大和科大的域名第 3 周再开放", tag: "audience" }],
  },
};

/** Chinese words people type when splitting, mapped to the task keys the demo logic reads. */
export const ZH_TASKS: [RegExp, string, string][] = [
  [/推广|增长|营销|市场/, "growth", "推广"],
  [/定价|价格|收费/, "pricing", "定价"],
  [/开发|代码|构建|技术/, "build", "开发"],
  [/路演|演示|宣讲/, "pitch", "路演"],
];

/** Display names for agents in a Chinese room; the @handle stays English so mentions keep working. */
export const ZH_AGENT_NAMES: Record<string, string> = { Growth: "推广智能体", Pricing: "定价智能体", Code: "代码智能体", Pitch: "路演智能体", Research: "调研智能体", Business: "商业模式智能体" };
