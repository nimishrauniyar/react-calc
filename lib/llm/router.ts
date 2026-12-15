import { gemini, geminiModel } from "./gemini";
import { groq, groqModel } from "./groq";
import { offline } from "./offline";
import { LlmError, type LlmCall } from "./types";

export type Provider = { name: string; model: string; call: LlmCall };

export function providers(o: { allowOffline: boolean }): Provider[] {
  const list: Provider[] = [];
  if (process.env.GEMINI_API_KEY) list.push({ name: "Gemini", model: geminiModel(), call: gemini });
  if (process.env.GROQ_API_KEY) list.push({ name: "Groq", model: groqModel(), call: groq });
  if (!list.length && o.allowOffline) list.push({ name: "Offline fixture", model: "no LLM key set", call: offline });
  return list;
}

export async function* complete(
  list: Provider[],
  start: number,
  args: { system: string; user: string; signal: AbortSignal },
  onSwitch: (p: Provider, reason?: string) => void,
): AsyncGenerator<{ text: string; provider: number }> {
  let lastErr: unknown;
  for (let i = start; i < list.length; i++) {
    const p = list[i];
    onSwitch(p, i > start && lastErr ? String(lastErr instanceof Error ? lastErr.message : lastErr).slice(0, 160) : undefined);
    let yielded = false;
    try {
      for await (const text of p.call(args)) {
        yielded = true;
        yield { text, provider: i };
      }
      return;
    } catch (e) {
      if (args.signal.aborted) throw e;
      lastErr = e;
      if (yielded) throw e;
      if (e instanceof LlmError && e.kind === "config") continue;
    }
  }
  throw lastErr ?? new LlmError("No LLM provider configured. Set GEMINI_API_KEY or GROQ_API_KEY.", "config");
}
