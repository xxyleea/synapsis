// The servers a signed-in user has joined, newest first (Supabase mode only).
import { userFrom } from "@/lib/auth";
import { listMemberships } from "@/lib/store";

export async function GET(req: Request) {
  const user = await userFrom(req);
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  try {
    const servers = await listMemberships(user.id);
    return Response.json({ email: user.email, servers }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Could not load your servers." }, { status: 500 });
  }
}
