// /try gives each visitor their own copy of the demo server, with sub-threads already running.
import { after } from "next/server";
import { makeTryServer } from "@/lib/engine";

export const maxDuration = 60;

export async function GET(req: Request) {
  const { slug, ctx } = await makeTryServer();
  after(() => ctx.drain());
  return Response.redirect(new URL(`/s/${slug}?try=1`, req.url), 303);
}
