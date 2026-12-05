import { after } from "next/server";
import { Ctx, getOrCreate, join } from "@/lib/engine";
import { userFrom } from "@/lib/auth";

export const maxDuration = 30;

export async function POST(req: Request, rc: RouteContext<"/api/s/[slug]/join">) {
  const { slug } = await rc.params;
  const body = await req.json().catch(() => ({}));
  try {
    if (!(await getOrCreate(slug))) return Response.json({ error: "Server not found." }, { status: 404 });
    const ctx = new Ctx(slug);
    const user = await userFrom(req);
    const res = await join(ctx, String(body.name || ""), user?.id ?? null);
    after(() => ctx.drain());
    return Response.json(res);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Could not join." }, { status: 500 });
  }
}
