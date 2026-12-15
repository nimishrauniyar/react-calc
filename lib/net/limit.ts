const buckets = new Map<string, { n: number; reset: number }>();

/** Best-effort per-instance limiter. Serverless instances do not share memory, so this slows abuse rather than stopping it. */
export function limited(req: Request, name: string, max: number, windowMs = 60_000): boolean {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
  const k = `${name}:${ip}`;
  const now = Date.now();
  const b = buckets.get(k);
  if (!b || b.reset < now) {
    if (buckets.size > 5000) for (const [key, v] of buckets) if (v.reset < now) buckets.delete(key);
    buckets.set(k, { n: 1, reset: now + windowMs });
    return false;
  }
  b.n++;
  return b.n > max;
}

export const tooMany = () => Response.json({ error: "Too many requests. Wait a minute and try again." }, { status: 429, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
