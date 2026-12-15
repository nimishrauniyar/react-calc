import { createHmac, timingSafeEqual } from "node:crypto";
import { stableStringify } from "./codegen/hash";

function secret(): string {
  const s = process.env.REPLAY_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.VERCEL_ENV === "production") throw new Error("REPLAY_SECRET must be set (16+ chars) in production");
  return "dev-only-replay-secret-change-me";
}

export function sign(payload: unknown): string {
  return createHmac("sha256", secret()).update(stableStringify(payload)).digest("hex");
}

export function verify(payload: unknown, signature: string | undefined): boolean {
  if (!signature || !/^[0-9a-f]{64}$/.test(signature)) return false;
  const a = Buffer.from(sign(payload), "hex");
  const b = Buffer.from(signature, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
