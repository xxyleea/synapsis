// Live updates in local mode (Server-Sent Events). In Supabase mode browsers use Realtime instead.
import { bus } from "@/lib/store";

export async function GET(req: Request, ctx: RouteContext<"/api/s/[slug]/events">) {
  const { slug } = await ctx.params;
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const send = (v: number) => controller.enqueue(enc.encode(`data: ${v}\n\n`));
      const onChange = (v: number) => send(v);
      bus.on(slug, onChange);
      const ping = setInterval(() => controller.enqueue(enc.encode(": ping\n\n")), 20000);
      send(0);
      cleanup = () => {
        clearInterval(ping);
        bus.off(slug, onChange);
      };
      req.signal.addEventListener("abort", () => {
        cleanup();
        try { controller.close(); } catch {}
      });
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" },
  });
}
