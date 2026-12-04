// Model calls go through aicodewith.ai (OpenAI-compatible, bring your own key).
// No key, a failed call or the per-server cap reached -> returns null and agents use scripted text.

export const DEFAULT_MODEL = process.env.AICODEWITH_MODEL || "claude-sonnet-5-5";
export const CALL_CAP = Number(process.env.SYNAPSIS_MAX_CALLS || 150);
const SERVER_KEY = process.env.AICODEWITH_API_KEY || "";
const BASE_URL = (process.env.AICODEWITH_BASE_URL || "https://api.aicodewith.ai/v1").replace(/\/$/, "");
export const hasServerKey = !!SERVER_KEY && !SERVER_KEY.includes("YOUR_");

export interface AskResult {
  text: string | null;
  tokens: number;
  cost: number;
  error: string | null;
}

// A public link: cap model calls across every server on this instance, per UTC day.
const DAILY_CAP = Number(process.env.SYNAPSIS_DAILY_MAX_CALLS || 2000);
let day = "", today = 0;
function spend(): boolean {
  const d = new Date().toISOString().slice(0, 10);
  if (d !== day) { day = d; today = 0; }
  if (today >= DAILY_CAP) return false;
  today++;
  return true;
}

export async function ask(key: string | null, model: string | null, system: string, user: string, maxTokens = 600): Promise<AskResult> {
  const k = key || (hasServerKey ? SERVER_KEY : null);
  if (!k) return { text: null, tokens: 0, cost: 0, error: null };
  if (!spend()) return { text: null, tokens: 0, cost: 0, error: k ? "Daily limit for this demo reached; agents use scripted replies until tomorrow." : null };
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25_000);
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        authorization: `Bearer ${k}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: model || DEFAULT_MODEL,
        // Headroom for models that reason before answering; the prompts keep replies short.
        max_tokens: maxTokens + 1000,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
    });
    clearTimeout(timer);
    const j = await res.json().catch(() => null);
    if (!res.ok) return { text: null, tokens: 0, cost: 0, error: `${res.status} ${j?.error?.message || res.statusText}` };
    const text = String(j?.choices?.[0]?.message?.content || "").trim() || null;
    return { text, tokens: Number(j?.usage?.total_tokens || 0), cost: Number(j?.usage?.cost || 0), error: null };
  } catch (e) {
    return { text: null, tokens: 0, cost: 0, error: e instanceof Error ? e.message : String(e) };
  }
}

export function parseJSON<T = unknown>(t: string | null): T | null {
  if (!t) return null;
  const m = t.match(/[\[{][\s\S]*[\]}]/);
  if (!m) return null;
  try {
    return JSON.parse(m[0]) as T;
  } catch {
    return null;
  }
}

/** The model ids a key can use, from the provider's OpenAI-compatible /models list. */
export async function listModels(key: string): Promise<{ ids: string[]; error: string | null }> {
  try {
    const res = await fetch(`${BASE_URL}/models`, { headers: key ? { authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(15_000) });
    const j = await res.json().catch(() => null);
    if (!res.ok) return { ids: [], error: `${res.status} ${j?.error?.message || res.statusText}` };
    const ids = (Array.isArray(j?.data) ? j.data : []).map((m: { id?: string }) => String(m?.id || "")).filter(Boolean);
    return { ids: [...new Set<string>(ids)].sort(), error: null };
  } catch (e) {
    return { ids: [], error: e instanceof Error ? e.message : String(e) };
  }
}
