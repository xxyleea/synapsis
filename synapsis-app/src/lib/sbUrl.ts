// Supabase clients need the bare project URL (https://<ref>.supabase.co). People often paste
// the REST URL (…/rest/v1/), a trailing slash or the dashboard link; each of those breaks every
// request with "Invalid path specified in request URL". Clean it up instead of failing.
export function cleanSupabaseUrl(raw: string | undefined): string {
  const v = String(raw || "").trim().replace(/^['"]|['"]$/g, "");
  if (!v || v.includes("YOUR_")) return "";
  try {
    const u = new globalThis.URL(/^https?:\/\//.test(v) ? v : `https://${v}`);
    // A dashboard link: https://supabase.com/dashboard/project/<ref>/...
    const ref = u.pathname.match(/\/project\/([a-z0-9]{10,})/i)?.[1];
    if (/(^|\.)supabase\.com$/i.test(u.hostname) && ref) return `https://${ref}.supabase.co`;
    return u.origin;
  } catch {
    return "";
  }
}
