import { detect } from "@/lib/ingest/detect";
import { limited, tooMany } from "@/lib/net/limit";
import { bad } from "@/lib/sse";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(req: Request) {
  if (limited(req, "detect", 30)) return tooMany();
  const { url } = (await req.json().catch(() => ({}))) as { url?: string };
  if (!url || typeof url !== "string") return bad("url is required");
  try {
    const d = await detect(url.trim());
    return Response.json({ kind: d.kind, finalUrl: d.finalUrl, specUrl: d.specUrl, trail: d.trail });
  } catch (e) {
    const trail = (e as { trail?: unknown }).trail ?? [];
    return Response.json({ error: e instanceof Error ? e.message : String(e), trail }, { status: 422 });
  }
}
