export type ProviderId = "gemini" | "groq";
export type ModelKeys = Partial<Record<ProviderId, string>>;

export const KEY_SHAPE: Record<ProviderId, RegExp> = {
  gemini: /^AIza[0-9A-Za-z_-]{35}$/,
  groq: /^gsk_[0-9A-Za-z]{40,64}$/,
};

export const KEY_HINT: Record<ProviderId, string> = {
  gemini: "starts with AIza, 39 characters",
  groq: "starts with gsk_",
};

const ANY_KEY = /AIza[0-9A-Za-z_-]{35}|gsk_[0-9A-Za-z]{20,}/g;

/** Strips anything shaped like a provider key, plus the exact keys in play, from text that may reach the browser or a log. */
export function scrub(text: string, keys: ModelKeys = {}): string {
  let out = text.replace(ANY_KEY, "[key]");
  for (const k of Object.values(keys)) if (k) out = out.split(k).join("[key]");
  return out;
}

/** Keeps only well-formed keys. Anything else is dropped, never echoed. */
export function parseKeys(input: unknown): { keys: ModelKeys; rejected: ProviderId[] } {
  const keys: ModelKeys = {};
  const rejected: ProviderId[] = [];
  if (!input || typeof input !== "object") return { keys, rejected };
  for (const id of ["gemini", "groq"] as const) {
    const v = (input as Record<string, unknown>)[id];
    if (typeof v !== "string" || !v.trim()) continue;
    if (KEY_SHAPE[id].test(v.trim())) keys[id] = v.trim();
    else rejected.push(id);
  }
  return { keys, rejected };
}
