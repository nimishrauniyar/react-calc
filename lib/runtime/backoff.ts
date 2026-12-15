export function retryAfterMs(value: string | null | undefined, now = Date.now()): number | undefined {
  if (!value) return undefined;
  const secs = Number(value);
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000);
  const at = Date.parse(value);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

export function backoffMs(attempt: number, retryAfter?: number, cap = 8000): number {
  if (retryAfter !== undefined) return Math.min(retryAfter, 30000);
  const base = 500 * 2 ** attempt;
  return Math.min(cap, base) * (0.5 + Math.random() * 0.5);
}

export const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
