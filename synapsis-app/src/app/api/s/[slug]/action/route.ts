import { after } from "next/server";
import { act, Ctx } from "@/lib/engine";
import { userFrom } from "@/lib/auth";

// Agents keep working after the response is sent (typing, model calls, revisions).
export const maxDuration = 60;

export async function POST(req: Request, rc: RouteContext<"/api/s/[slug]/action">) {
  const { slug } = await rc.params;
  const body = await req.json().catch(() => ({}));
  const ctx = new Ctx(slug);
  try {
    const user = await userFrom(req);
    const res = await act(ctx, String(body.me || ""), body, user?.id ?? null);
    after(() => ctx.drain());
    return Response.json(res);
  } catch (e) {
    console.error(e);
    return Response.json({ error: e instanceof Error ? e.message : "Something went wrong on the server." }, { status: 500 });
  }
}
