import { kindOf } from "./gemini";
import { scrub } from "./keys";
import { LlmError, type LlmCall } from "./types";

export const groqModel = () => process.env.GROQ_MODEL || "llama-3.3-70b-versatile";

export const groq: LlmCall = async function* ({ system, user, signal, key }) {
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
    throw new LlmError(`Groq ${res.status}: ${scrub(text, { groq: key }).slice(0, 300)}`, kindOf(res.status, text));
  }
  const j = await res.json();
  yield String(j.choices?.[0]?.message?.content ?? "");
};
