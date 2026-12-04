// Model calls go through OpenRouter (any model, bring your own key).
// No key, a failed call or the per-server cap reached -> returns null and agents use scripted text.

export const DEFAULT_MODEL = process.env.OPENROUTER_MODEL || "anthropic/claude-sonnet-4.5";
export const CALL_CAP = Number(process.env.SYNAPSIS_MAX_CALLS || 150);
const SERVER_KEY = process.env.OPENROUTER_API_KEY || "";
export const hasServerKey = !!SERVER_KEY && !SERVER_KEY.includes("YOUR_");

export interface AskResult {
  text: string | null;
  tokens: number;
  cost: number;
  error: string | null;
}

export async function ask(key: string | null, model: string | null, system: string, user: string, maxTokens = 600): Promise<AskResult> {
  const k = key || (hasServerKey ? SERVER_KEY : null);
  if (!k) return { text: null, tokens: 0, cost: 0, error: null };
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25_000);
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        authorization: `Bearer ${k}`,
        "content-type": "application/json",
        "x-title": "Synapsis",
      },
      body: JSON.stringify({
        model: model || DEFAULT_MODEL,
        max_tokens: maxTokens,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        usage: { include: true },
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
