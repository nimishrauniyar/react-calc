import { authHeaders } from "./auth";
import { backoffMs, retryAfterMs } from "./backoff";
import { guardRequest } from "./guard";
import type { Logger } from "./log";
import type { ClientOptions, ExchangeRecord, Limits, Manifest, Stats } from "./types";

export class ApiError extends Error {
  constructor(public status: number, public hint: string, public url: string) {
    super(`${status} ${hint}`);
    this.name = "ApiError";
  }
}

export class CapError extends Error {
  constructor(public cap: "calls" | "timeout") {
    super(`Stopped: ${cap} limit reached`);
    this.name = "CapError";
  }
}

export type Ctx = {
  manifest: Manifest;
  opts: ClientOptions;
  limits: Limits;
  stats: Stats;
  log: Logger;
  sleep: (ms: number) => Promise<void>;
  token?: string;
};

function hintFor(status: number, manifest: Manifest): string {
  if (status === 401) return "Token missing, invalid or expired";
  if (status === 403) {
    const s = manifest.auth.scopes.length ? ` (needs: ${manifest.auth.scopes.join(", ")})` : "";
    return `Token lacks permission for this endpoint${s}`;
  }
  if (status === 404) return "Endpoint or resource not found";
  if (status >= 500) return "Server error from the API";
  return "Unexpected response";
}

const KEEP_HEADERS = ["link", "retry-after", "x-ratelimit-remaining", "x-ratelimit-reset", "content-type"];

export async function request(ctx: Ctx, url: string): Promise<{ body: unknown; headers: Headers }> {
  const { manifest, stats, limits, log } = ctx;
  const target = guardRequest("GET", url, manifest.base_url);
  if (!stats.hosts.includes(target.host)) stats.hosts.push(target.host);
  const doFetch = ctx.opts.fetch ?? fetch;
  const maxRetries = Math.min(5, Math.max(0, manifest.rate_limit.max_retries));
  let refreshed = false;

  for (let attempt = 0; ; attempt++) {
    const remaining = limits.timeoutMs - (Date.now() - stats.started_at);
    if (remaining <= 0) throw new CapError("timeout");
    if (stats.calls >= limits.maxCalls) throw new CapError("calls");
    stats.calls++;

    const t0 = Date.now();
    let res: Response;
    try {
      res = await doFetch(target.toString(), {
        method: "GET",
        headers: { Accept: "application/json", ...authHeaders(manifest, ctx.opts, ctx.token) },
        signal: AbortSignal.timeout(Math.min(remaining, 15000)),
      });
    } catch (err) {
      const ms = Date.now() - t0;
      log("warn", "request.network_error", { url: target.toString(), ms, attempt, error: String(err) });
      if (attempt >= maxRetries) throw err;
      stats.retries++;
      await ctx.sleep(backoffMs(attempt));
      continue;
    }
    const ms = Date.now() - t0;
    const text = await res.text();
    let body: unknown = text;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {}

    const headers: Record<string, string> = {};
    for (const h of KEEP_HEADERS) {
      const v = res.headers.get(h);
      if (v) headers[h] = v;
    }
    const rec: ExchangeRecord = { method: "GET", url: target.toString(), status: res.status, latency_ms: ms, attempt, headers, body };
    ctx.opts.onExchange?.(rec);
    log(res.ok ? "info" : "warn", "request", { method: "GET", path: target.pathname + target.search, status: res.status, ms, attempt });

    if (res.ok) return { body, headers: res.headers };

    const rateLimited = res.status === manifest.rate_limit.on_status || res.status === 429;
    if (rateLimited) stats.rate_limited++;
    if ((rateLimited || res.status >= 500) && attempt < maxRetries) {
      const ra = retryAfterMs(res.headers.get(manifest.rate_limit.retry_after_header || "retry-after"));
      const wait = backoffMs(attempt, ra);
      stats.retries++;
      log("warn", rateLimited ? "rate_limited" : "server_error_retry", { status: res.status, wait_ms: Math.round(wait), attempt });
      await ctx.sleep(wait);
      continue;
    }
    if (res.status === 401 && ctx.opts.refreshToken && !refreshed) {
      refreshed = true;
      ctx.token = await ctx.opts.refreshToken();
      log("info", "auth.refreshed");
      continue;
    }
    throw new ApiError(res.status, hintFor(res.status, manifest), target.pathname);
  }
}
