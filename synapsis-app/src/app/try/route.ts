// /try gives each visitor their own copy of the demo server, with sub-threads already running.
import { after } from "next/server";
import { makeTryServer } from "@/lib/engine";

export const maxDuration = 60;

export async function GET() {
  const { slug, ctx } = await makeTryServer();
  after(() => ctx.drain());
  // A relative Location: behind Render's proxy req.url says localhost:10000, not the public host.
  return new Response(null, { status: 303, headers: { location: `/s/${slug}?try=1` } });
}
