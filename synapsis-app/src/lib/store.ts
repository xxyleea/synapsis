// Where server state lives.
// - Local mode (no Supabase env vars): in memory on this Node process; live updates via SSE.
// - Supabase mode: one row per server in `synapsis_servers` (state jsonb + version),
//   written with optimistic locking; live updates via a Supabase Realtime broadcast.
import { EventEmitter } from "node:events";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { ServerState } from "./types";
import { cleanSupabaseUrl } from "./sbUrl";

const URL = cleanSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
const SERVICE = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
export const storageMode: "local" | "supabase" = URL && SERVICE && !SERVICE.includes("YOUR_") ? "supabase" : "local";

type Row = { state: ServerState; version: number };

const g = globalThis as unknown as {
  __synMem?: Map<string, Row>;
  __synBus?: EventEmitter;
  __synSb?: SupabaseClient;
  __synLocks?: Map<string, Promise<unknown>>;
};
const mem = (g.__synMem ||= new Map());
export const bus = (g.__synBus ||= new EventEmitter());
bus.setMaxListeners(500);
const locks = (g.__synLocks ||= new Map());

export function sb(): SupabaseClient {
  if (!g.__synSb) g.__synSb = createClient(URL, SERVICE, { auth: { persistSession: false } });
  return g.__synSb;
}

export async function load(slug: string): Promise<Row | null> {
  if (storageMode === "local") {
    const r = mem.get(slug);
    return r ? { state: structuredClone(r.state), version: r.version } : null;
  }
  const { data, error } = await sb().from("synapsis_servers").select("state, version").eq("slug", slug).maybeSingle();
  if (error) throw new Error(`Supabase load failed: ${error.message}`);
  return data ? { state: data.state as ServerState, version: data.version as number } : null;
}

export async function create(state: ServerState): Promise<void> {
  if (storageMode === "local") {
    mem.set(state.slug, { state: structuredClone(state), version: 1 });
  } else {
    const { error } = await sb().from("synapsis_servers").upsert({ slug: state.slug, state, version: 1, updated_at: new Date().toISOString() });
    if (error) throw new Error(`Supabase create failed: ${error.message}`);
  }
  await notify(state.slug, 1);
}

async function save(slug: string, state: ServerState, version: number): Promise<boolean> {
  if (storageMode === "local") {
    const cur = mem.get(slug);
    if (!cur || cur.version !== version) return false;
    mem.set(slug, { state, version: version + 1 });
    return true;
  }
  const { data, error } = await sb()
    .from("synapsis_servers")
    .update({ state, version: version + 1, updated_at: new Date().toISOString() })
    .eq("slug", slug)
    .eq("version", version)
    .select("version");
  if (error) throw new Error(`Supabase save failed: ${error.message}`);
  return !!data && data.length === 1;
}

async function notify(slug: string, version: number) {
  if (storageMode === "local") {
    bus.emit(slug, version);
    return;
  }
  try {
    const ch = sb().channel(`synapsis:${slug}`);
    await ch.httpSend("changed", { version });
    await sb().removeChannel(ch);
  } catch (e) {
    console.error("[synapsis] broadcast failed", e);
  }
}

/**
 * Apply `fn` to the latest state and save it. `fn` may run more than once if another
 * write lands first (Supabase mode), so it must only change `state` and return data,
 * never start side effects itself.
 */
export async function mutate<T>(slug: string, fn: (s: ServerState) => T): Promise<T> {
  // Serialize writes per server inside this process (cuts down on retries).
  const prev = locks.get(slug) || Promise.resolve();
  let release!: () => void;
  const mine = new Promise<void>((r) => (release = r));
  const chained = prev.then(() => mine);
  locks.set(slug, chained);
  await prev;
  try {
    for (let attempt = 0; attempt < 8; attempt++) {
      const row = await load(slug);
      if (!row) throw new Error("Server not found.");
      const out = fn(row.state);
      if (await save(slug, row.state, row.version)) {
        await notify(slug, row.version + 1);
        return out;
      }
      await new Promise((r) => setTimeout(r, 40 + Math.random() * 120));
    }
    throw new Error("Too many people are writing at once. Try again.");
  } finally {
    release();
    if (locks.get(slug) === chained) locks.delete(slug);
  }
}

// ------------------------------------------------------------------ accounts: which servers a signed-in user belongs to
export type Membership = { slug: string; person_id: string; server_name: string; last_seen: string };

export async function recordMembership(uid: string, slug: string, personId: string, serverName: string): Promise<void> {
  if (storageMode !== "supabase") return;
  const { error } = await sb().from("synapsis_members").upsert({ user_id: uid, slug, person_id: personId, server_name: serverName, last_seen: new Date().toISOString() });
  if (error) console.error("[synapsis] membership save failed", error.message);
}

export async function listMemberships(uid: string): Promise<Membership[]> {
  if (storageMode !== "supabase") return [];
  const { data, error } = await sb().from("synapsis_members").select("slug, person_id, server_name, last_seen").eq("user_id", uid).order("last_seen", { ascending: false }).limit(50);
  if (error) throw new Error(`Supabase load failed: ${error.message}`);
  return (data || []) as Membership[];
}
