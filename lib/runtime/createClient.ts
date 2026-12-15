import { defaultSleep } from "./backoff";
import { queryAll, queryOne } from "./jsonpath";
import { createLogger } from "./log";
import { paginate } from "./paginate";
import { ApiError, CapError, request, type Ctx } from "./request";
import { fill, MissingVarError, splitRequest, type Vars } from "./template";
import type { ClientOptions, Limits, Manifest, Stats, Stream, UsageEvent, User, UserStatus } from "./types";

const DEFAULT_LIMITS: Limits = { maxCalls: 500, maxRecords: 10000, timeoutMs: 120000 };
const STATUSES: UserStatus[] = ["active", "pending", "inactive"];

export function newStats(): Stats {
  return { calls: 0, retries: 0, rate_limited: 0, pages: 0, users: 0, usage: 0, dropped: 0, hosts: [], stops: {}, started_at: Date.now(), elapsed_ms: 0 };
}

function mapRow(stream: Stream, record: unknown, item: unknown): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  for (const f of stream.map) {
    let v: unknown = f.const;
    if (v === undefined && f.path) v = queryOne(record, f.path, item);
    if (v !== undefined && v !== null && f.enum_map?.length) {
      const hit = f.enum_map.find((e) => e.from.toLowerCase() === String(v).toLowerCase());
      if (hit) v = hit.to;
    }
    if (v !== undefined && v !== null) row[f.field] = v;
  }
  return row;
}

function toUser(row: Record<string, unknown>): User | null {
  const external_id = row.external_id != null ? String(row.external_id) : "";
  const email = row.email != null ? String(row.email) : "";
  if (!external_id || !email) return null;
  const raw = String(row.status ?? "active").toLowerCase();
  const status = (STATUSES as string[]).includes(raw) ? (raw as UserStatus) : "inactive";
  const u: User = { external_id, email, status };
  if (row.name != null) u.name = String(row.name);
  if (row.role != null) u.role = String(row.role);
  if (row.last_active_at != null) u.last_active_at = String(row.last_active_at);
  return u;
}

function toUsage(row: Record<string, unknown>): UsageEvent | null {
  const value = Number(row.value ?? 1);
  if (row.user_ref == null || row.timestamp == null || row.metric == null || !Number.isFinite(value)) return null;
  return { user_ref: String(row.user_ref), metric: String(row.metric), value, timestamp: String(row.timestamp) };
}

export function createClient(manifest: Manifest, opts: ClientOptions = {}) {
  const limits: Limits = { ...DEFAULT_LIMITS, ...opts.limits };
  const stats = newStats();
  const ctx: Ctx = {
    manifest,
    opts,
    limits,
    stats,
    sleep: opts.sleep ?? defaultSleep,
    token: opts.token,
    log: createLogger(opts.onLog, () => [ctx.token ?? "", opts.password ?? ""]),
  };
  let vars: Vars | undefined;

  async function bootstrap(): Promise<Vars> {
    if (vars) return vars;
    const v: Vars = {};
    for (const b of manifest.bootstrap) {
      const { path } = splitRequest(b.request);
      const { body } = await request(ctx, new URL(fill(path, v), manifest.base_url).toString());
      for (const x of b.extract) {
        let val = queryOne(body, x.path);
        if (typeof val === "string" && x.transform === "last_segment") val = val.split("/").filter(Boolean).pop();
        if (val !== undefined && val !== null) v[`bootstrap.${x.name}`] = String(val);
      }
      ctx.log("info", "bootstrap", { id: b.id, keys: b.extract.map((x) => x.name) });
    }
    vars = v;
    return v;
  }

  function buildUrl(stream: Stream, v: Vars): URL {
    const { method, path } = splitRequest(stream.request);
    if (method !== "GET") throw new Error(`Stream ${stream.id} is not a GET request`);
    const url = new URL(fill(path, v), manifest.base_url);
    for (const p of stream.params) {
      try {
        url.searchParams.set(p.name, decodeURIComponent(fill(p.value, v)));
      } catch (e) {
        if (!(e instanceof MissingVarError)) throw e;
      }
    }
    return url;
  }

  async function* rows(entity: "users" | "usage", extra: Vars): AsyncGenerator<Record<string, unknown>> {
    const v = { ...(await bootstrap()), ...extra };
    let emitted = 0;
    for (const stream of manifest.streams.filter((s) => s.entity === entity)) {
      ctx.log("info", "stream.start", { stream: stream.id });
      try {
        for await (const page of paginate(ctx, stream, buildUrl(stream, v))) {
          for (const record of page.records) {
            const items = stream.explode ? queryAll(record, stream.explode) : [undefined];
            for (const item of items) {
              if (emitted >= limits.maxRecords) {
                stats.stops[stream.id] = "cap";
                ctx.log("warn", "cap.records", { stream: stream.id, max: limits.maxRecords });
                return;
              }
              emitted++;
              yield mapRow(stream, record, item);
            }
          }
        }
        stats.stops[stream.id] = "end";
      } catch (err) {
        if (err instanceof CapError) {
          stats.stops[stream.id] = "cap";
          ctx.log("warn", "cap", { stream: stream.id, cap: err.cap });
          return;
        }
        stats.stops[stream.id] = "error";
        const fields = err instanceof ApiError ? { status: err.status, hint: err.hint, path: err.url } : { error: String(err) };
        ctx.log("error", "stream.failed", { stream: stream.id, ...fields });
        throw err;
      } finally {
        stats.elapsed_ms = Date.now() - stats.started_at;
      }
    }
  }

  return {
    stats,
    limits,
    async *listUsers(): AsyncGenerator<User> {
      const seen = new Set<string>();
      for await (const row of rows("users", {})) {
        const u = toUser(row);
        if (!u) {
          stats.dropped++;
          continue;
        }
        const key = u.email.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        stats.users++;
        yield u;
      }
    },
    async *listUsage(o: { since?: string } = {}): AsyncGenerator<UsageEvent> {
      for await (const row of rows("usage", { since: o.since })) {
        const e = toUsage(row);
        if (!e) {
          stats.dropped++;
          continue;
        }
        stats.usage++;
        yield e;
      }
    },
  };
}

export type Client = ReturnType<typeof createClient>;
