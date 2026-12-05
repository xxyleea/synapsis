// Accounts (Supabase mode only): the browser signs in with an email link and sends its
// access token as "Authorization: Bearer <token>"; the server checks it with Supabase Auth.
// In local mode there are no accounts and everyone joins by name.
import { sb, storageMode } from "./store";

export type User = { id: string; email: string | null };

export async function userFrom(req: Request): Promise<User | null> {
  if (storageMode !== "supabase") return null;
  const h = req.headers.get("authorization") || "";
  const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!token) return null;
  try {
    const { data, error } = await sb().auth.getUser(token);
    if (error || !data.user) return null;
    return { id: data.user.id, email: data.user.email ?? null };
  } catch {
    return null;
  }
}
