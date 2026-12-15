import type { Manifest } from "./runtime/types";

export const BRIEF = [
  { id: "client", label: "API client", detail: "client.ts: runtime + validated manifest" },
  { id: "auth", label: "Auth setup", detail: "Bearer, API key, basic, OAuth2 refresh hook" },
  { id: "users_usage", label: "Users and usage", detail: "Mapped to the CloudEagle schema" },
  { id: "errors", label: "Error handling", detail: "401, 403, 404 hints; 429 and 5xx retries" },
  { id: "pagination", label: "Pagination", detail: "Cursor, next URL, offset, page, Link header" },
  { id: "logging", label: "Logging", detail: "JSON lines with PII and token masking" },
] as const;

export function briefStatus(m: Manifest | null | undefined): Record<string, { ok: boolean; note: string; gaps: number }> {
  const out: Record<string, { ok: boolean; note: string; gaps: number }> = {};
  const has = !!m;
  const users = m?.streams.filter((s) => s.entity === "users") ?? [];
  const usage = m?.streams.filter((s) => s.entity === "usage") ?? [];
  const gaps = m?.gaps.length ?? 0;
  out.client = { ok: has, note: has ? `${m!.streams.length} streams, ${m!.bootstrap.length} bootstrap` : "no manifest", gaps: 0 };
  out.auth = { ok: has, note: has ? `${m!.auth.type}${m!.auth.scopes.length ? ` · ${m!.auth.scopes.length} scopes` : ""}` : "", gaps: 0 };
  out.users_usage = { ok: users.length > 0, note: `${users.length} users, ${usage.length} usage streams`, gaps };
  out.errors = { ok: has, note: has ? `retry on ${m!.rate_limit.on_status} and 5xx, max ${m!.rate_limit.max_retries}` : "", gaps: has && !m!.rate_limit.evidence.length ? 1 : 0 };
  out.pagination = { ok: has, note: [...new Set(m?.streams.map((s) => s.pagination.type) ?? [])].join(", "), gaps: 0 };
  out.logging = { ok: has, note: "masked JSON lines", gaps: 0 };
  return out;
}
