import { gemini, geminiModel } from "./gemini";
import { groq, groqModel } from "./groq";
import type { ModelKeys } from "./keys";
import { offline } from "./offline";
import { LlmError } from "./types";

export type Provider = { name: string; model: string; call: (a: { system: string; user: string; signal: AbortSignal }) => AsyncGenerator<string> };

/** Keys arrive per request from the browser and live only in these closures for its duration. */
export function providers(o: { keys: ModelKeys; fixture: boolean }): Provider[] {
  const list: Provider[] = [];
  const { gemini: gk, groq: qk } = o.keys;
  if (gk) list.push({ name: "Gemini", model: geminiModel(), call: (a) => gemini({ ...a, key: gk }) });
  if (qk) list.push({ name: "Groq", model: groqModel(), call: (a) => groq({ ...a, key: qk }) });
  if (!list.length && o.fixture) list.push({ name: "Offline fixture", model: "recorded Calendly manifest", call: (a) => offline({ ...a, key: "" }) });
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
    }
  }
  throw lastErr ?? new LlmError("No model key was provided.", "config");
}
