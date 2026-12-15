import { GEMINI_RESPONSE_SCHEMA } from "../manifest/schema";
import { LlmError, type LlmCall } from "./types";

export const geminiModel = () => process.env.GEMINI_MODEL || "gemini-2.5-flash";

export const gemini: LlmCall = async function* ({ system, user, signal }) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new LlmError("GEMINI_API_KEY is not set", "config");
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
    throw new LlmError(`Gemini ${res.status}: ${text.slice(0, 300)}`, res.status === 429 ? "quota" : res.status >= 500 ? "server" : "request");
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
