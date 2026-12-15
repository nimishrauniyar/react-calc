import { geminiModel } from "@/lib/llm/gemini";
import { groqModel } from "@/lib/llm/groq";
import { limited, tooMany } from "@/lib/net/limit";
import { KEY_SHAPE, type ProviderId } from "@/lib/llm/keys";

export const runtime = "nodejs";

type Verdict = "ok" | "rejected" | "quota" | "unreachable" | "malformed";

/** Costs nothing: reads model metadata, sends no prompt. The key is used for this one request and dropped. */
async function probe(id: ProviderId, key: string): Promise<Verdict> {
  const req =
    id === "gemini"
      ? new Request(`https://generativelanguage.googleapis.com/v1beta/models/${geminiModel()}`, { headers: { "x-goog-api-key": key } })
      : new Request(`https://api.groq.com/openai/v1/models/${groqModel()}`, { headers: { Authorization: `Bearer ${key}` } });
  try {
    const res = await fetch(req, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (res.ok) return "ok";
    if (res.status === 429) return "quota";
    if (res.status === 400 || res.status === 401 || res.status === 403) return "rejected";
    return "unreachable";
  } catch {
    return "unreachable";
  }
}

export async function POST(req: Request) {
  if (limited(req, "keycheck", 20)) return tooMany();
  const body = (await req.json().catch(() => null)) as { provider?: string; key?: unknown } | null;
  const id = body?.provider;
  const headers = { "Cache-Control": "no-store" };
  if (id !== "gemini" && id !== "groq") return Response.json({ error: "unknown provider" }, { status: 400, headers });
  const key = typeof body?.key === "string" ? body.key.trim() : "";
  const verdict: Verdict = KEY_SHAPE[id].test(key) ? await probe(id, key) : "malformed";
  return Response.json({ provider: id, verdict }, { headers });
}
