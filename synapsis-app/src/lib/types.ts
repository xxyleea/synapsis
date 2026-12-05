// Shared types for one Synapsis server. The whole server is stored as one
// versioned JSON document (see store.ts); the browser gets it with secrets removed.

export type ReplyMode = "mention" | "relevant";
export type FindingStatus = "draft" | "approved" | "rejected" | "skipped" | "superseded";
export type FindingKind = "Decision" | "Recommendation" | "Risk" | "Open question" | "Note";

export interface Person {
  id: string;
  name: string;
  handle: string;
  ini: string;
  joinedAt: number;
  lastSeen: number;
  role?: string; // e.g. marketing, developer (shown in Members)
  uid?: string; // signed-in account (Supabase Auth user id) that owns this seat. Never sent to browsers.
  account?: boolean; // public only: this seat belongs to a signed-in account
}

export interface Agent {
  id: string;
  name: string;
  handle: string;
  task: string;
  threadId: string | null; // null = server-level agent (Coordinator, Pitch…)
  ownerId: string | null; // person whose key pays (bring your own agent)
  model: string | null; // aicodewith.ai model id; null = server default
  instructions: string;
  replyMode: ReplyMode;
  status: "idle" | "working" | "paused";
  instr: Record<string, { value: string; by: string; msg: string }>;
  builtin?: "coordinator";
}

export interface Card {
  type: string;
  [k: string]: unknown;
}

export interface Msg {
  id: string;
  cid: string;
  atype: "person" | "agent" | "system";
  author?: string;
  text: string;
  time: string;
  at: number;
  replyTo?: string | null;
  visibleTo?: string | null;
  steeredFrom?: { cid: string; by: string } | null;
  card?: Card | null;
}

export interface Channel {
  id: string;
  type: "channel";
  name: string;
  goal: string;
  caps: { budget?: number; currency: string };
  ownerId: string | null;
  messages: Msg[];
}

export interface Thread {
  id: string;
  type: "thread";
  channelId: string;
  name: string;
  task: string;
  ownerKind: "person" | "agent";
  ownerId: string;
  status: "working" | "waiting" | "conflict" | "done" | "idle";
  deadline: string | null;
  /** Set when the sub-thread was merged back into its channel. Reopening clears it. */
  merged?: { by: string; at: number; msg: string } | null;
  /** Parent sub-thread, for a sub-sub-thread. Unset: the parent is the channel. */
  parentId?: string | null;
  /** Ancestors this thread's agent doesn't read (switched off in Memory). */
  contextOff?: string[];
  agents: string[];
  people: string[];
  findings: string[];
  messages: Msg[];
}

export type Cont = Channel | Thread;

export interface Finding {
  id: string;
  tid: string;
  channelId: string;
  author: string; // agent or person id
  msg: string;
  kind: FindingKind;
  text: string;
  tag: string | null;
  amount: number | null;
  status: FindingStatus;
  suggest: { verdict: "keep" | "reject"; why: string } | null;
  decidedBy: string | null;
  decidedAt: number | null;
  reason: string | null; // why it was rejected / superseded / sent back
  fixture?: boolean;
  edited?: boolean;
  options?: string[]; // a choice: pick one, and the card becomes "question: option"
  shipped?: string | null; // e.g. "PR #42" once the Code Agent's change is approved
  /** Set on a revision: the approved decision that made the agent rewrite this. */
  because?: string | null;
  /** Set on a decision whose approval made other agents update their work. */
  ripple?: Ripple | null;
  /** Show first on Home (a decision that shapes every thread). */
  pin?: boolean;
  /** A choice card that was answered: the picked option is now the decision. */
  chosen?: boolean;
  /** The option picked on a choice card, as written. */
  picked?: string;
  createdAt: number;
}

export interface Ripple {
  at: number;
  by: string;
  rows: { aid: string; tid: string; state: "revising" | "updated" | "unchanged"; fids: string[] }[];
}

export interface Conflict {
  id: string;
  channelId: string;
  kind: "budget" | "instruction" | "ai" | "time";
  tag: string;
  findingIds: string[];
  msgIds: string[]; // conflict cards posted (channel + each sub-thread)
  state: "open" | "kept_both" | "resolved";
  total?: number;
  cap?: number;
  note?: string;
  choices?: { id: string; label: string }[]; // time conflicts: what the owner can pick
  resolution?: string;
  resolvedBy?: string;
  createdAt: number;
}

export interface HistoryEntry {
  id: string;
  at: number;
  time: string;
  actor: string;
  action: string;
  text: string;
  statuses: Record<string, FindingStatus>; // snapshot used by "return to this checkpoint"
}

export interface ServerState {
  slug: string;
  name: string;
  template: "demo" | "blank" | "build";
  lang?: "en" | "zh"; // language of the scripted demo content and agent replies
  createdAt: number;
  seq: number;
  people: Record<string, Person>;
  agents: Record<string, Agent>;
  conts: Record<string, Cont>;
  channelOrder: string[];
  threadOrder: string[];
  findings: Record<string, Finding>;
  conflicts: Record<string, Conflict>;
  history: HistoryEntry[];
  typing: Record<string, string[]>;
  usage: { calls: number; tokens: number; cost: number; lastError: string | null; byAgent?: Record<string, { calls: number; tokens: number; cost: number }> };
  settings: {
    approval: "human" | "ai";
    conflictDecider: "owner" | "vote";
    aiCheckEvery: number;
  };
  files?: Record<string, MemoryFile>; // shared context every agent reads
  secrets: Record<string, string>; // personId -> aicodewith.ai key. Never sent to browsers.
  models?: Record<string, string>; // personId -> model id their key runs
}

export interface PublicState extends Omit<ServerState, "secrets"> {
  keys: Record<string, boolean>; // which people have saved a key
  mode: { storage: "local" | "supabase"; ai: "live" | "scripted"; serverKey: boolean; cap: number; defaultModel: string };
  version: number;
}

/** A Code Agent change waiting on two approvals: copy and look (channel owner) and code (sub-thread owner). */
export interface PRCard extends Card {
  type: "code";
  fid: string;
  pr: number;
  title: string;
  summary: string;
  steps: { op: "read" | "edit"; file: string; add?: number; del?: number }[];
  test: string;
  preview: { title: string; sub: string; cta: string };
  approvals: { copy: { by: string; at: number } | null; code: { by: string; at: number } | null };
  state: "open" | "shipped";
}

/** A file or note added to team memory. Text only; agents read it with every call. */
export interface MemoryFile {
  id: string;
  kind: "file" | "note";
  name: string;
  text: string;
  size: number;
  addedBy: string;
  at: number;
  outdated?: boolean;
  /** Channel or sub-thread it belongs to: that chat and everything below it read it. Unset: whole server. */
  scope?: string | null;
}
