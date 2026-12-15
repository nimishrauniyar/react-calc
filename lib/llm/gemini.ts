import { GEMINI_RESPONSE_SCHEMA } from "../manifest/schema";
import { scrub } from "./keys";
import { LlmError, type LlmCall } from "./types";

export const geminiModel = () => process.env.GEMINI_MODEL || "gemini-2.5-flash";

export const gemini: LlmCall = async function* ({ system, user, signal, key }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel()}:streamGenerateContent?alt=sse`;
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: user }] }],
    generationConfig: { temperature: 0, responseMimeType: "application/json", responseJsonSchema: GEMINI_RESPONSE_SCHEMA, maxOutputTokens: 16384 },
  };
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify(body),
    signal: AbortSignal.any([signal, AbortSignal.timeout(90000)]),
  });
  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => "");
    throw new LlmError(`Gemini ${res.status}: ${scrub(text, { gemini: key }).slice(0, 300)}`, kindOf(res.status, text));
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let i: number;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      try {
        const j = JSON.parse(line.slice(5));
        const text = (j.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
        if (text) yield text;
      } catch {}
    }
  }
};

export function kindOf(status: number, body = ""): "auth" | "quota" | "server" | "request" {
  const badKey = status === 401 || status === 403 || (status === 400 && /api[ _-]?key/i.test(body));
  return badKey ? "auth" : status === 429 || status === 413 ? "quota" : status >= 500 ? "server" : "request";
}
