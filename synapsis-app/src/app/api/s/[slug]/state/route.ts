import { after, type NextRequest } from "next/server";
import { getOrCreate, ping, toPublic } from "@/lib/engine";

export async function GET(req: NextRequest, ctx: RouteContext<"/api/s/[slug]/state">) {
  const { slug } = await ctx.params;
  try {
    const row = await getOrCreate(slug);
    if (!row) return Response.json({ error: "Server not found." }, { status: 404 });
    const me = req.nextUrl.searchParams.get("me");
    if (me && row.state.people[me]) after(() => ping(slug, me));
    return Response.json(toPublic(row.state, row.version), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Could not load the server." }, { status: 500 });
  }
}
