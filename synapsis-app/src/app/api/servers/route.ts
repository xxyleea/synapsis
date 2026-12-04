import { createServer } from "@/lib/engine";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  try {
    const slug = await createServer(String(body.name || "My team"), body.template === "demo" || body.template === "build" ? body.template : "blank");
    return Response.json({ ok: true, slug });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Could not create the server." }, { status: 500 });
  }
}
