import { LlmError, type LlmCall } from "./types";

export const groqModel = () => process.env.GROQ_MODEL || "llama-3.3-70b-versatile";

export const groq: LlmCall = async function* ({ system, user, signal }) {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new LlmError("GROQ_API_KEY is not set", "config");
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: groqModel(),
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(90000)]),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new LlmError(`Groq ${res.status}: ${text.slice(0, 300)}`, res.status === 429 || res.status === 413 ? "quota" : res.status >= 500 ? "server" : "request");
  }
  const j = await res.json();
  yield String(j.choices?.[0]?.message?.content ?? "");
};
