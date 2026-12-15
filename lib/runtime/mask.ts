const EMAIL = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9-])[A-Za-z0-9.-]*\.([A-Za-z]{2,})/g;
const PII_KEYS = new Set(["name", "full_name", "display_name", "user_name", "first_name", "last_name"]);

export function fnv(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0").slice(0, 4);
}

export function maskEmail(email: string): string {
  return email.replace(EMAIL, (full, a, d, tld) => `${a}***.${fnv(full.toLowerCase())}@${d}***.${tld}`);
}

export function maskName(name: string): string {
  const t = name.trim();
  return t ? `${t[0]}***` : t;
}

export function maskToken(token: string): string {
  if (token.length <= 8) return "****";
  return `${token.slice(0, 4)}…${token.slice(-4)}`;
}

export function isMaskedEmail(s: string): boolean {
  return /^[^@]\*\*\*\.[0-9a-f]{4}@[^@]\*\*\*\.[A-Za-z]{2,}$/.test(s);
}

export function maskText(text: string, secrets: string[] = []): string {
  let out = text.replace(EMAIL, (m) => maskEmail(m));
  for (const s of secrets) if (s && s.length > 3) out = out.split(s).join(maskToken(s));
  return out;
}

export function maskDeep<T>(value: T, secrets: string[] = []): T {
  const walk = (v: unknown, key?: string): unknown => {
    if (typeof v === "string") {
      if (key && PII_KEYS.has(key)) return maskName(v);
      return maskText(v, secrets);
    }
    if (Array.isArray(v)) return v.map((x) => walk(x));
    if (v && typeof v === "object") {
      const o: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) o[k] = walk(x, k);
      return o;
    }
    return v;
  };
  return walk(value) as T;
}
